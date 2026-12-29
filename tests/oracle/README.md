# Outside solver

Used only to test the engine; never shipped. `answers.json` holds the best scores found by [HiGHS](https://highs.dev), so the normal tests need no Python.

To solve the cases again:

```
python -m venv tests/oracle/.venv
tests/oracle/.venv/Scripts/python -m pip install highspy==1.16.1 numpy==2.6.0
npm run oracle
```

`solve.py` gets the arrows between riders from the engine, then finds the loops itself. It therefore checks loop finding and choosing, but not the rules that decide the arrows. `packages/checker` covers those.
