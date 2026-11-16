from dataclasses import dataclass
from typing import Literal
import numpy as np

DEFAULT_SAMPLE_RATE = 22050
DEFAULT_HOP_LENGTH_SAMPLES = 64   # ~2.9 milliseconds per analysis frame at 22,050 Hz
DEFAULT_WINDOW_LENGTH_SAMPLES = 512  # ~23.2 milliseconds per pitch estimation window

DetectedArticulationType = Literal["picked", "hammer_on", "pull_off", "slide", "bend", "vibrato"]
DetectedPickIntensity = Literal["none", "soft", "normal", "accent"]


@dataclass(frozen=True)
class DetectedGuitarNote:
    """
    A single guitar note detected from an audio waveform by `detect_notes_from_audio()`.

    Fields:
        - midi_pitch (int): Starting integer MIDI note number (e.g., 71 = B4 on String 2 Fret 12).
        - start_seconds (float): Timestamp in seconds when the note starts.
        - end_seconds (float): Timestamp in seconds when the note ends.
        - articulation (DetectedArticulationType): "picked", "hammer_on", "pull_off", "slide", "bend", or "vibrato".
        - pick_intensity (DetectedPickIntensity): "none" (for legato), "soft", "normal", or "accent".
        - bend_semitones (float): Detected pitch bend or slide distance in semitones (e.g., 2.0, 1.0, 0.0, -5.0).
    """
    midi_pitch: int
    start_seconds: float
    end_seconds: float
    articulation: DetectedArticulationType
    pick_intensity: DetectedPickIntensity
    bend_semitones: float = 0.0


def hertz_to_midi(frequency_in_hertz: float) -> float:
    """
    What it does:
        Converts a physical sound wave frequency in Hertz (cycles per second) into its
        fractional MIDI note number, where 440.0 Hertz is MIDI 69.0 (A4).

    Inputs:
        - frequency_in_hertz (float): Positive vibration frequency in Hertz (e.g., 440.0).

    Outputs:
        - float: Fractional MIDI note number (e.g., 69.0 for 440.0 Hz, 71.0 for 493.88 Hz).

    Use Cases:
        - Converts the fundamental frequency detected in each audio frame into
          semitone space so we can round to frets or measure bends in semitones.

    Example:
        Input:
            hertz_to_midi(440.0)
            hertz_to_midi(293.6648)
        Output:
            69.0
            62.0
    """
    return float(69.0 + 12.0 * np.log2(max(frequency_in_hertz, 1e-6) / 440.0))


def estimate_frame_pitch_in_midi(
    audio_frame: np.ndarray,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    minimum_frequency_hertz: float = 75.0,
    maximum_frequency_hertz: float = 1500.0,
) -> float:
    """
    What it does:
        Estimates the fundamental pitch (in fractional MIDI) of a single short audio frame
        using the McLeod Pitch Method (Normalized Square Difference Function, NSDF):
        1. Computes autocorrelation via Fast Fourier Transform (FFT) for speed.
        2. Normalizes the autocorrelation into the range [-1.0, +1.0] across all guitar
           lag periods (75 Hz Low D/E up to 1,500 Hz 24th-fret High E).
        3. Selects the first major peak above 82% of the global maximum peak (which prevents
           jumping up +12 frets to the 2nd harmonic) and refines it with parabolic interpolation.

    Inputs:
        - audio_frame (np.ndarray): 1D `float32`/`float64` slice of audio samples (typically 512 samples).
        - sample_rate (int): Samples per second (default 22,050 Hz).
        - minimum_frequency_hertz (float): Lowest valid guitar pitch in Hz (default 75.0 Hz).
        - maximum_frequency_hertz (float): Highest valid guitar pitch in Hz (default 1,500.0 Hz).

    Outputs:
        - float: Detected fractional MIDI pitch (e.g., 71.02), or `np.nan` if the frame is silent/unvoiced.

    Use Cases:
        - Called on every analysis frame of a recorded guitar bar to build the continuous pitch contour.

    Example:
        Input:
            time_array = np.arange(512) / 22050
            sine_440 = np.sin(2 * np.pi * 440.0 * time_array)
            estimate_frame_pitch_in_midi(sine_440, sample_rate=22050)
        Output:
            69.0
    """
    frame_length = len(audio_frame)
    centered_frame = audio_frame.astype(np.float64) - float(np.mean(audio_frame))
    frame_energy = float(np.sum(centered_frame ** 2))
    if frame_energy < 1e-6:
        return float("nan")

    fft_size = 1 << (2 * frame_length - 1).bit_length()
    fft_spectrum = np.fft.rfft(centered_frame, n=fft_size)
    autocorrelation = np.fft.irfft(fft_spectrum * np.conj(fft_spectrum), n=fft_size)[:frame_length]

    cumulative_squares = np.cumsum(centered_frame ** 2)
    normalizer = cumulative_squares[-1] + cumulative_squares[::-1]
    nsdf = 2.0 * autocorrelation / np.maximum(normalizer, 1e-12)

    minimum_lag = max(2, int(sample_rate / maximum_frequency_hertz))
    maximum_lag = min(frame_length - 2, int(sample_rate / minimum_frequency_hertz))
    if minimum_lag >= maximum_lag:
        return float("nan")

    search_slice = nsdf[minimum_lag : maximum_lag + 1]
    local_maxima_indices: list[int] = []
    for relative_index in range(1, len(search_slice) - 1):
        value = search_slice[relative_index]
        if value > 0.45 and value >= search_slice[relative_index - 1] and value >= search_slice[relative_index + 1]:
            local_maxima_indices.append(minimum_lag + relative_index)

    if not local_maxima_indices:
        return float("nan")

    highest_peak_value = max(float(nsdf[lag_index]) for lag_index in local_maxima_indices)
    selection_threshold = 0.82 * highest_peak_value
    chosen_lag_index = next(
        lag_index for lag_index in local_maxima_indices if nsdf[lag_index] >= selection_threshold
    )

    left_value = float(nsdf[chosen_lag_index - 1])
    center_value = float(nsdf[chosen_lag_index])
    right_value = float(nsdf[chosen_lag_index + 1])
    denominator = left_value - 2.0 * center_value + right_value
    fractional_offset = 0.5 * (left_value - right_value) / denominator if abs(denominator) > 1e-12 else 0.0
    refined_lag = float(chosen_lag_index) + float(np.clip(fractional_offset, -0.5, 0.5))

    detected_frequency_hertz = float(sample_rate) / refined_lag
    return hertz_to_midi(detected_frequency_hertz)


def classify_pick_intensity(peak_rms_amplitude: float) -> DetectedPickIntensity:
    """
    What it does:
        Maps the peak Root-Mean-Square (RMS) loudness at the start of a picked guitar note
        into a musical dynamic label (`"soft"`, `"normal"`, or `"accent"`).

    Inputs:
        - peak_rms_amplitude (float): Peak RMS amplitude measured in the first 35ms of the note.

    Outputs:
        - DetectedPickIntensity: `"soft"`, `"normal"`, or `"accent"`.

    Use Cases:
        - Distinguishes ghost/soft pick strokes from normal and heavily accented pick strokes.

    Example:
        Input:
            classify_pick_intensity(0.22)
            classify_pick_intensity(0.46)
        Output:
            "soft"
            "accent"
    """
    if peak_rms_amplitude >= 0.43:
        return "accent"
    if peak_rms_amplitude >= 0.28:
        return "normal"
    return "soft"


def detect_notes_from_audio(
    audio_waveform: np.ndarray,
    sample_rate: int = DEFAULT_SAMPLE_RATE,
    hop_length_samples: int = DEFAULT_HOP_LENGTH_SAMPLES,
) -> list[DetectedGuitarNote]:
    """
    What it does:
        Analyzes a guitar audio waveform (`float32` array) and extracts every played note,
        including its exact start/end times, starting MIDI pitch, pick intensity, and
        guitar articulation (`"picked"`, `"hammer_on"`, `"pull_off"`, `"slide"`, `"bend"`, or `"vibrato"`):
        1. Slides across the audio in 2.9ms (`64`-sample) frames, computing each frame's
           fractional MIDI pitch (`estimate_frame_pitch_in_midi`), RMS loudness, and
           high-frequency pick-click energy.
        2. Identifies right-hand pick strokes AND left-hand legato pitch steps (`_split_legato_plateaus`).
        3. Uses `compute_aperiodic_pick_click_energy()` at each note's exact onset to verify
           whether the note was struck by the pick (`> 0.0015`) or slurred via hammer-on/pull-off.

    Inputs:
        - audio_waveform (np.ndarray): 1D NumPy array of `float32` guitar audio samples.
        - sample_rate (int): Audio sample rate in Hz (default 22,050 Hz).
        - hop_length_samples (int): Step size in samples between analysis frames (default 64).

    Outputs:
        - list[DetectedGuitarNote]: Chronological list of detected guitar notes with their
          pitches, start/end timestamps, articulations, pick intensities, and bend amounts.

    Use Cases:
        - Core audio-to-note transcription step in Scoreline (`Task 2`), feeding directly into
          the 16-slot metronome quantizer (`Task 3`) and 24-fret variation solver (`Task 4`).

    Example:
        Input:
            detected = detect_notes_from_audio(bar_audio_waveform, sample_rate=22050)
        Output:
            [DetectedGuitarNote(midi_pitch=71, start_seconds=0.0, end_seconds=0.49, articulation="bend", pick_intensity="accent", bend_semitones=2.0), ...]
    """
    total_samples = len(audio_waveform)
    if total_samples < DEFAULT_WINDOW_LENGTH_SAMPLES:
        return []

    frame_count = 1 + (total_samples - DEFAULT_WINDOW_LENGTH_SAMPLES) // hop_length_samples
    frame_times_seconds = np.arange(frame_count, dtype=np.float64) * (hop_length_samples / sample_rate)
    frame_midi_pitches = np.full(frame_count, np.nan, dtype=np.float64)
    frame_rms_amplitudes = np.zeros(frame_count, dtype=np.float64)
    frame_click_energies = np.zeros(frame_count, dtype=np.float64)

    short_click_window = 220  # ~10 milliseconds

    for frame_index in range(frame_count):
        sample_start = frame_index * hop_length_samples
        analysis_window = audio_waveform[sample_start : sample_start + DEFAULT_WINDOW_LENGTH_SAMPLES]
        click_slice = audio_waveform[sample_start : sample_start + short_click_window]

        rms_amplitude = float(np.sqrt(np.mean(analysis_window.astype(np.float64) ** 2)))
        frame_rms_amplitudes[frame_index] = rms_amplitude

        if rms_amplitude > 0.02:
            frame_midi_pitches[frame_index] = estimate_frame_pitch_in_midi(analysis_window, sample_rate)
            # 4th-order difference 75th-percentile energy isolates >4 kHz pick-scrape bursts
            # while suppressing guitar harmonics (1x..4x) and ignoring 1-sample boundary steps
            fourth_differences_squared = np.diff(click_slice.astype(np.float64), n=4) ** 2
            frame_click_energies[frame_index] = float(np.percentile(fourth_differences_squared, 75))

    # 1. Detect right-hand Pick Stroke onset frames from local peaks in 4th-difference click energy
    pick_onset_frames: list[int] = []
    minimum_frames_between_picks = max(1, int(0.065 * sample_rate / hop_length_samples))

    for frame_index in range(frame_count):
        click_energy = frame_click_energies[frame_index]
        previous_energy = frame_click_energies[frame_index - 1] if frame_index > 0 else 0.0
        next_energy = frame_click_energies[frame_index + 1] if frame_index + 1 < frame_count else 0.0

        baseline_start = max(0, frame_index - 10)
        baseline_end = max(0, frame_index - 3)
        baseline_energy = (
            float(np.mean(frame_click_energies[baseline_start:baseline_end]))
            if baseline_end > baseline_start
            else 0.0
        )

        is_local_peak = click_energy >= previous_energy and click_energy >= next_energy
        is_pick_spike = click_energy > 0.008 and (frame_index == 0 or click_energy > baseline_energy * 2.5)

        if is_local_peak and is_pick_spike:
            if not pick_onset_frames or (frame_index - pick_onset_frames[-1]) >= minimum_frames_between_picks:
                pick_onset_frames.append(frame_index)

    if not pick_onset_frames:
        first_voiced = np.where(~np.isnan(frame_midi_pitches))[0]
        if len(first_voiced) == 0:
            return []
        pick_onset_frames = [int(first_voiced[0])]

    # 2. Split each inter-pick segment into sub-notes if discrete legato steps occur
    detected_notes: list[DetectedGuitarNote] = []

    for segment_index, start_frame in enumerate(pick_onset_frames):
        raw_end_frame = (
            pick_onset_frames[segment_index + 1]
            if segment_index + 1 < len(pick_onset_frames)
            else frame_count
        )
        voiced_offsets = np.where(frame_rms_amplitudes[start_frame:raw_end_frame] > 0.025)[0]
        if len(voiced_offsets) == 0:
            continue
        end_frame = start_frame + int(voiced_offsets[-1]) + 1

        segment_pitches = frame_midi_pitches[start_frame:end_frame]
        valid_mask = ~np.isnan(segment_pitches)
        if np.sum(valid_mask) < 3:
            continue

        peak_rms = float(np.max(frame_rms_amplitudes[start_frame : min(end_frame, start_frame + 10)]))
        initial_pick_intensity = classify_pick_intensity(peak_rms)

        sub_segments = _split_legato_plateaus(segment_pitches, start_frame, end_frame)
        if len(sub_segments) > 1:
            for sub_index, (sub_start_frame, sub_end_frame, plateau_midi) in enumerate(sub_segments):
                if sub_index == 0:
                    note_articulation: DetectedArticulationType = "picked"
                    note_pick_intensity: DetectedPickIntensity = initial_pick_intensity
                else:
                    previous_midi = sub_segments[sub_index - 1][2]
                    note_articulation = "hammer_on" if plateau_midi >= previous_midi else "pull_off"
                    note_pick_intensity = "none"

                detected_notes.append(
                    DetectedGuitarNote(
                        midi_pitch=plateau_midi,
                        start_seconds=round(float(frame_times_seconds[sub_start_frame]), 4),
                        end_seconds=round(
                            float(
                                frame_times_seconds[sub_end_frame]
                                if sub_end_frame < frame_count
                                else total_samples / sample_rate
                            ),
                            4,
                        ),
                        articulation=note_articulation,
                        pick_intensity=note_pick_intensity,
                        bend_semitones=0.0,
                    )
                )
        else:
            base_midi, contour_articulation, bend_amount = _classify_single_note_contour(
                segment_pitches[valid_mask]
            )
            detected_notes.append(
                DetectedGuitarNote(
                    midi_pitch=base_midi,
                    start_seconds=round(float(frame_times_seconds[start_frame]), 4),
                    end_seconds=round(
                        float(
                            frame_times_seconds[end_frame]
                            if end_frame < frame_count
                            else total_samples / sample_rate
                        ),
                        4,
                    ),
                    articulation=contour_articulation,
                    pick_intensity=initial_pick_intensity,
                    bend_semitones=bend_amount,
                )
            )

    return detected_notes


def _split_legato_plateaus(
    segment_pitches: np.ndarray,
    start_frame: int,
    end_frame: int,
) -> list[tuple[int, int, int]]:
    """
    What it does:
        Inspects the pitch contour between two pick strokes to determine whether the
        player executed discrete left-hand hammer-ons/pull-offs (where pitch locks closely
        onto integer frets and steps instantaneously between them without spending time
        gliding through fractional quarter-tones).

    Inputs:
        - segment_pitches (np.ndarray): Fractional MIDI pitches for frames `[start_frame:end_frame]`.
        - start_frame (int): Global start frame index of the pick segment.
        - end_frame (int): Global end frame index of the pick segment.

    Outputs:
        - list[tuple[int, int, int]]: List of `(sub_start_frame, sub_end_frame, integer_midi_pitch)`
          plateaus. Returns a multi-element list only when genuine step-plateaus exist.

    Use Cases:
        - Separates legato hammer-on/pull-off runs (like `8 -> 9 -> 11`) from smooth bends/slides.

    Example:
        Input:
            pitches = np.array([58.0]*15 + [59.0]*15 + [61.0]*15)
            _split_legato_plateaus(pitches, start_frame=0, end_frame=45)
        Output:
            [(0, 15, 58), (15, 30, 59), (30, 45, 61)]
    """
    valid_pitches = segment_pitches[~np.isnan(segment_pitches)]
    if len(valid_pitches) < 12:
        return []

    fractional_deviation = np.abs(valid_pitches - np.round(valid_pitches))
    fraction_of_gliding_frames = float(np.mean(fractional_deviation > 0.18))
    if fraction_of_gliding_frames > 0.18:
        return []

    rounded_pitches = np.round(segment_pitches)
    plateaus: list[tuple[int, int, int]] = []
    current_sub_start = 0
    current_midi = int(np.nanmedian(rounded_pitches[:8]))

    minimum_steady_frames = 10  # ~29 milliseconds of steady fretted pitch at 64-sample hop
    for relative_index in range(minimum_steady_frames, len(rounded_pitches) - minimum_steady_frames + 1):
        lookahead_window = rounded_pitches[relative_index : relative_index + minimum_steady_frames]
        if np.any(np.isnan(lookahead_window)):
            continue
        candidate_midi = int(lookahead_window[0])
        if candidate_midi != current_midi and np.all(lookahead_window == candidate_midi):
            if (relative_index - current_sub_start) >= minimum_steady_frames:
                plateaus.append(
                    (start_frame + current_sub_start, start_frame + relative_index, current_midi)
                )
                current_sub_start = relative_index
                current_midi = candidate_midi

    if plateaus and (len(rounded_pitches) - current_sub_start) >= minimum_steady_frames:
        plateaus.append((start_frame + current_sub_start, end_frame, current_midi))

    return plateaus if len(plateaus) >= 2 else []


def _classify_single_note_contour(
    valid_pitches: np.ndarray,
) -> tuple[int, DetectedArticulationType, float]:
    """
    What it does:
        Examines the pitch contour of a single note to determine its starting fret pitch
        (`base_midi_pitch`), whether it is a `"bend"`, `"slide"`, `"vibrato"`, or `"picked"`
        note, and its `bend_semitones` distance.

    Inputs:
        - valid_pitches (np.ndarray): 1D array of voiced fractional MIDI pitches for the note.

    Outputs:
        - tuple[int, DetectedArticulationType, float]: `(base_midi_pitch, articulation, bend_semitones)`.

    Use Cases:
        - Called by `detect_notes_from_audio()` for each single-note segment.

    Example:
        Input:
            _classify_single_note_contour(np.linspace(71.0, 73.0, 40))
        Output:
            (71, "bend", 2.0)
    """
    initial_window = valid_pitches[2 : min(12, len(valid_pitches))]
    if len(initial_window) == 0:
        initial_window = valid_pitches
    base_midi_pitch = int(round(float(np.median(initial_window))))

    # Trim final 3 frames of the note so boundary overlap with the next note never looks like a bend
    interior_pitches = valid_pitches[:-3] if len(valid_pitches) > 10 else valid_pitches
    pitch_deltas = interior_pitches - float(base_midi_pitch)
    max_upward_semitones = float(np.percentile(pitch_deltas, 92))
    max_downward_semitones = float(np.percentile(pitch_deltas, 8))

    if max_downward_semitones <= -0.85:
        ending_midi = int(round(float(np.median(interior_pitches[-8:]))))
        slide_semitones = float(ending_midi - base_midi_pitch)
        return base_midi_pitch, "slide", slide_semitones

    if max_upward_semitones >= 0.45:
        quantized_bend = round(max_upward_semitones * 2.0) / 2.0
        return base_midi_pitch, "bend", float(quantized_bend)

    if len(interior_pitches) >= 25 and 0.16 <= max_upward_semitones < 0.45:
        smoothed_deltas = np.convolve(pitch_deltas, np.ones(5) / 5.0, mode="valid")
        oscillation_peaks = 0
        for index in range(1, len(smoothed_deltas) - 1):
            if (
                smoothed_deltas[index] > 0.14
                and smoothed_deltas[index] >= smoothed_deltas[index - 1]
                and smoothed_deltas[index] > smoothed_deltas[index + 1]
            ):
                oscillation_peaks += 1
        if oscillation_peaks >= 2:
            return base_midi_pitch, "vibrato", 0.0

    return base_midi_pitch, "picked", 0.0
