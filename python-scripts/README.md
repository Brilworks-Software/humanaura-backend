# Python Scripts for Humanaura Agent

This directory contains Python scripts that are executed by the Node.js backend via the Python Bridge.

## Setup

1. Create a virtual environment:
```bash
python3 -m venv venv
source venv/bin/activate  # On Windows: venv\Scripts\activate
```

2. Install dependencies:
```bash
pip install -r requirements.txt
```

## Script Structure

All scripts should follow this pattern:

```python
import sys
import json

def main(input_data):
    # Your logic here
    result = {"key": "value"}
    return result

if __name__ == "__main__":
    try:
        # Read input from command line argument
        input_data = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
        
        # Process
        result = main(input_data)
        
        # Output JSON to stdout
        print(json.dumps({
            "success": True,
            "result": result,
            "error": None
        }))
    except Exception as e:
        print(json.dumps({
            "success": False,
            "result": None,
            "error": str(e)
        }))
        sys.exit(1)
```

## Available Scripts

- `_health_check.py` - Verifies Python environment is working
- `advanced_vision.py` - Advanced vision analysis using OpenCV
- `ocr_enhanced.py` - Enhanced OCR with preprocessing

## Communication Protocol

**Input (from Node.js):**
```json
{
  "action": "analyze",
  "data": {...}
}
```

**Output (to Node.js):**
```json
{
  "success": true,
  "result": {...},
  "error": null
}
```
