#!/usr/bin/env python3
"""
Video Analyzer - Extract steps from screen recording videos
Analyzes uploaded videos to learn user workflows
"""
import cv2
import json
import numpy as np
from pathlib import Path
import pytesseract
from datetime import datetime


class VideoAnalyzer:
    """
    Analyzes screen recording videos to extract user actions
    """
    
    def __init__(self, video_path, output_dir='learned_workflows'):
        self.video_path = video_path
        self.output_dir = Path(output_dir)
        self.output_dir.mkdir(exist_ok=True)
        
        self.steps = []
        self.current_frame = None
        self.previous_frame = None
        self.frame_count = 0
        
    def analyze(self):
        """Analyze the video and extract steps"""
        print(f"🎥 Analyzing video: {self.video_path}")
        
        cap = cv2.VideoCapture(self.video_path)
        
        if not cap.isOpened():
            raise ValueError(f"Could not open video: {self.video_path}")
        
        fps = cap.get(cv2.CAP_PROP_FPS)
        total_frames = int(cap.get(cv2.CAP_PROP_FRAME_COUNT))
        duration = total_frames / fps if fps > 0 else 0
        
        print(f"📊 Video info: {total_frames} frames, {fps:.2f} FPS, {duration:.2f}s duration")
        
        # Sample frames (not every frame, too many)
        sample_rate = max(1, int(fps / 2))  # Sample 2 frames per second
        
        while True:
            ret, frame = cap.read()
            if not ret:
                break
            
            self.frame_count += 1
            
            # Only process sampled frames
            if self.frame_count % sample_rate != 0:
                continue
            
            timestamp = self.frame_count / fps
            
            # Detect changes and actions
            if self.previous_frame is not None:
                self.detect_actions(frame, timestamp)
            
            self.previous_frame = frame.copy()
        
        cap.release()
        
        print(f"✅ Analysis complete! Found {len(self.steps)} steps")
        
        return self.steps
    
    def detect_actions(self, frame, timestamp):
        """Detect user actions between frames"""
        
        # 1. Detect significant changes (clicks, navigation)
        diff = cv2.absdiff(self.previous_frame, frame)
        gray_diff = cv2.cvtColor(diff, cv2.COLOR_BGR2GRAY)
        _, thresh = cv2.threshold(gray_diff, 30, 255, cv2.THRESH_BINARY)
        
        change_percentage = (np.count_nonzero(thresh) / thresh.size) * 100
        
        # Significant change detected (likely a click or page change)
        if change_percentage > 10:
            # Extract text from frame (URL bar, buttons, etc.)
            text = self.extract_text(frame)
            
            # Detect URL changes
            url = self.detect_url(text)
            
            # Detect button clicks
            buttons = self.detect_buttons(frame)
            
            step = {
                'timestamp': round(timestamp, 2),
                'type': 'action',
                'change_percentage': round(change_percentage, 2),
                'detected_text': text[:200] if text else None,
                'url': url,
                'buttons': buttons,
                'frame_number': self.frame_count
            }
            
            self.steps.append(step)
            
            print(f"  [{timestamp:.1f}s] Action detected: {change_percentage:.1f}% change")
            if url:
                print(f"    URL: {url}")
    
    def extract_text(self, frame):
        """Extract text from frame using OCR"""
        try:
            # Convert to grayscale
            gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
            
            # OCR
            text = pytesseract.image_to_string(gray)
            return text.strip()
        except Exception as e:
            return None
    
    def detect_url(self, text):
        """Detect URL from extracted text"""
        if not text:
            return None
        
        # Look for common URL patterns
        import re
        url_pattern = r'https?://[^\s]+'
        urls = re.findall(url_pattern, text)
        
        if urls:
            return urls[0]
        
        # Look for domain-like patterns
        domain_pattern = r'[a-zA-Z0-9-]+\.[a-zA-Z]{2,}'
        domains = re.findall(domain_pattern, text)
        
        if domains:
            return f"https://{domains[0]}"
        
        return None
    
    def detect_buttons(self, frame):
        """Detect clickable buttons in frame"""
        # Simple button detection using edge detection
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        edges = cv2.Canny(gray, 50, 150)
        
        # Find contours (potential buttons)
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        buttons = []
        for contour in contours[:10]:  # Limit to top 10
            area = cv2.contourArea(contour)
            if 1000 < area < 50000:  # Button-sized areas
                x, y, w, h = cv2.boundingRect(contour)
                buttons.append({
                    'x': int(x),
                    'y': int(y),
                    'width': int(w),
                    'height': int(h)
                })
        
        return buttons
    
    def save_workflow(self, name):
        """Save extracted steps as a workflow"""
        workflow = {
            'name': name,
            'created_at': datetime.now().isoformat(),
            'video_source': str(self.video_path),
            'total_steps': len(self.steps),
            'steps': self.steps
        }
        
        output_file = self.output_dir / f"{name}.json"
        
        with open(output_file, 'w') as f:
            json.dump(workflow, f, indent=2)
        
        print(f"💾 Workflow saved to: {output_file}")
        
        return output_file
    
    def generate_script(self, workflow_name):
        """Generate executable script from learned workflow"""
        script_lines = [
            "#!/usr/bin/env python3",
            "# Auto-generated workflow script",
            "from browser_controller import BrowserController",
            "import time",
            "",
            "def run_workflow():",
            "    browser = BrowserController(debug=True)",
            "    browser.start()",
            "    ",
            "    try:"
        ]
        
        for i, step in enumerate(self.steps):
            if step.get('url'):
                script_lines.append(f"        # Step {i+1}: Navigate")
                script_lines.append(f"        browser.goto('{step['url']}')")
                script_lines.append(f"        time.sleep(2)")
            
            if step.get('buttons'):
                script_lines.append(f"        # Step {i+1}: Click detected")
                script_lines.append(f"        # TODO: Add click logic")
        
        script_lines.extend([
            "    finally:",
            "        browser.close()",
            "",
            "if __name__ == '__main__':",
            "    run_workflow()"
        ])
        
        script_file = self.output_dir / f"{workflow_name}_script.py"
        
        with open(script_file, 'w') as f:
            f.write('\n'.join(script_lines))
        
        print(f"📜 Script generated: {script_file}")
        
        return script_file


def main(input_data):
    """Main entry point"""
    video_path = input_data.get('video_path') or input_data.get('file_path')
    workflow_name = input_data.get('workflow_name', 'learned_workflow')
    
    if not video_path:
        raise ValueError('video_path is required')
    
    analyzer = VideoAnalyzer(video_path)
    steps = analyzer.analyze()
    
    # Save workflow
    workflow_file = analyzer.save_workflow(workflow_name)
    
    # Generate executable script
    script_file = analyzer.generate_script(workflow_name)
    
    return {
        'total_steps': len(steps),
        'steps': steps,
        'workflow_file': str(workflow_file),
        'script_file': str(script_file)
    }


if __name__ == "__main__":
    import sys
    
    try:
        # Read input from command line argument
        input_data = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
        
        # Process
        result = main(input_data)
        
        # Output JSON to stdout
        print(json.dumps({
            'success': True,
            'result': result,
            'error': None
        }))
    except Exception as e:
        print(json.dumps({
            'success': False,
            'result': None,
            'error': str(e)
        }), file=sys.stderr)
        sys.exit(1)
