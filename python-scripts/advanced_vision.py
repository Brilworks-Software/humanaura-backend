#!/usr/bin/env python3
"""
Advanced vision analysis using OpenCV and image processing
"""
import sys
import json
import os

def analyze_image(image_path, options=None):
    """
    Analyze an image using advanced computer vision techniques
    
    Args:
        image_path: Path to the image file
        options: Optional configuration dict
    
    Returns:
        Analysis results dict
    """
    if options is None:
        options = {}
    
    # Check if file exists
    if not os.path.exists(image_path):
        raise FileNotFoundError(f"Image not found: {image_path}")
    
    try:
        import cv2
        import numpy as np
    except ImportError:
        return {
            "warning": "OpenCV not installed. Install with: pip install opencv-python",
            "basic_info": {
                "path": image_path,
                "exists": True,
                "size_bytes": os.path.getsize(image_path)
            }
        }
    
    # Load image
    img = cv2.imread(image_path)
    if img is None:
        raise ValueError(f"Failed to load image: {image_path}")
    
    # Basic image analysis
    height, width = img.shape[:2]
    channels = img.shape[2] if len(img.shape) > 2 else 1
    
    # Convert to grayscale for analysis
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if channels > 1 else img
    
    # Detect edges
    edges = cv2.Canny(gray, 50, 150)
    edge_density = np.count_nonzero(edges) / (height * width)
    
    # Calculate brightness
    brightness = np.mean(gray)
    
    # Detect contours (potential UI elements)
    contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    
    # Filter and analyze contours
    elements = []
    for i, contour in enumerate(contours[:50]):  # Limit to top 50
        area = cv2.contourArea(contour)
        if area > 100:  # Filter small noise
            x, y, w, h = cv2.boundingRect(contour)
            elements.append({
                "id": i,
                "type": "element",
                "bounds": {"x": int(x), "y": int(y), "width": int(w), "height": int(h)},
                "area": int(area),
                "aspect_ratio": round(w / h if h > 0 else 0, 2)
            })
    
    return {
        "image_info": {
            "width": int(width),
            "height": int(height),
            "channels": int(channels),
            "path": image_path
        },
        "analysis": {
            "brightness": round(float(brightness), 2),
            "edge_density": round(float(edge_density), 4),
            "total_contours": len(contours),
            "significant_elements": len(elements)
        },
        "elements": elements[:20],  # Return top 20 elements
        "confidence": 0.85
    }

def main(input_data):
    """Main entry point"""
    image_path = input_data.get('file_path') or input_data.get('image_path')
    if not image_path:
        raise ValueError("image_path or file_path is required")
    
    options = input_data.get('options', {})
    return analyze_image(image_path, options)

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
        }), file=sys.stderr)
        sys.exit(1)
