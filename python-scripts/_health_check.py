#!/usr/bin/env python3
"""
Health check script to verify Python environment
"""
import sys
import json

def main(input_data):
    """Simple health check"""
    return {
        "status": "healthy",
        "python_version": sys.version,
        "message": "Python bridge is working correctly"
    }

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
