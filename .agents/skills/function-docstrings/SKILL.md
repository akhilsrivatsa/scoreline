---
name: function-docstrings
description: Enforces comprehensive, structured docstrings on EVERY function written in Scoreline (Python or TypeScript). Every function must document: What it does, Inputs, Outputs, Use Cases, and Concrete Input/Output Examples. Activate whenever writing or editing code.
---

# Function Documentation & Naming Standard (`function-docstrings`)

Every function written in Scoreline (both `backend/` Python and `frontend/` TypeScript) **must** use full, unabbreviated variable/parameter names and include a complete docstring immediately inside (Python) or above (TS/JS) the function definition so the user can read any file like plain English.

## 1. Zero Abbreviations in Variable, Field, and Function Names
- **Never use cryptic short forms or single-letter variables** like `env`, `sec`, `idx`, `n`, `t`, `rng`, `hz`, `hf`, `spec`, `freq`.
- **Always spell out full English words:**
  - `start_seconds`, `duration_seconds`, `total_duration_seconds` (never `start_sec`, `dur_sec`)
  - `attack_envelope`, `decay_envelope` (never `attack_env`, `decay_env`)
  - `start_sample_index`, `end_sample_index`, `note_sample_count` (never `start_idx`, `end_idx`, `n`)
  - `time_in_seconds` (never `t`)
  - `frequencies_in_hertz`, `midi_to_hertz` (never `freqs_hz`, `midi_to_hz`)
  - `random_number_generator` (never `rng`)

## 2. Required 5 Sections in Every Function Docstring
1. **What it does:** Plain-English explanation of the function's purpose and how it works internally.
2. **Inputs (`Args`):** Every parameter, its type, units (e.g., Hz, seconds, MIDI integer), and valid values.
3. **Outputs (`Returns`):** Exact return type, structure, and what the returned data represents.
4. **Use Cases:** Why this function exists in Scoreline and which part of the pipeline calls it.
5. **Examples (`Example Input -> Output`):** Concrete, copy-pasteable example showing sample inputs and the exact output produced.

## Template (Python)
```python
def example_function(param_a: int, param_b: float) -> list[int]:
    """
    What it does:
        <Plain-English explanation of what the function computes and how.>

    Inputs:
        - param_a (int): <Description and units>
        - param_b (float): <Description and units>

    Outputs:
        - list[int]: <Description of returned value>

    Use Cases:
        - <When and why Scoreline calls this function>

    Example:
        Input:
            param_a = 62, param_b = 0.5
        Output:
            [62, 64]
    """
```
