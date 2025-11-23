# k6 Test Results Directory

This directory will store the results of k6 load tests.

## Structure

```
results/
├── baseline-results-{timestamp}.json    # Detailed test data
├── baseline-summary.json                # Summary metrics
└── *.html                               # HTML reports (if generated)
```

## Files are auto-generated

When you run `.\run-baseline-test.ps1`, results will be automatically saved here with timestamps.

## Gitignore

Large JSON files are excluded from git by default to keep the repository size small.
Only summaries and important results should be committed.
