#!/usr/bin/env python3
"""
Workflow Player - Replays learned workflows
"""
import json
import time
from pathlib import Path
from browser_controller import BrowserController


class WorkflowPlayer:
    """
    Plays back learned workflows
    """
    
    def __init__(self, workflow_file, user_id=None):
        self.workflow_file = Path(workflow_file)
        self.user_id = user_id
        self.workflow = None
        self.browser = None
        
        self.load_workflow()
    
    def load_workflow(self):
        """Load workflow from JSON file"""
        if not self.workflow_file.exists():
            raise FileNotFoundError(f"Workflow not found: {self.workflow_file}")
        
        with open(self.workflow_file, 'r') as f:
            self.workflow = json.load(f)
        
        print(f"📖 Loaded workflow: {self.workflow['name']}")
        print(f"   Steps: {self.workflow['total_steps']}")
    
    def play(self, headless=False):
        """Play the workflow"""
        print(f"\n▶️  Playing workflow: {self.workflow['name']}")
        
        self.browser = BrowserController(user_id=self.user_id, headless=headless, debug=True)
        self.browser.start()
        
        try:
            for i, step in enumerate(self.workflow['steps']):
                print(f"\n--- Step {i+1}/{self.workflow['total_steps']} ---")
                self.execute_step(step)
                time.sleep(1)  # Pause between steps
            
            print("\n✅ Workflow completed successfully!")
            
            # Keep browser open for inspection
            time.sleep(5)
            
        finally:
            self.browser.close()
    
    def execute_step(self, step):
        """Execute a single workflow step"""
        step_type = step.get('type')
        
        print(f"Type: {step_type}")
        print(f"Timestamp: {step.get('timestamp')}s")
        
        # Navigate if URL detected
        if step.get('url'):
            print(f"🌐 Navigating to: {step['url']}")
            self.browser.goto(step['url'])
            return
        
        # Click if buttons detected
        if step.get('buttons'):
            print(f"🖱️  Buttons detected: {len(step['buttons'])}")
            # TODO: Implement smart clicking based on button positions
        
        # Show detected text
        if step.get('detected_text'):
            text_preview = step['detected_text'][:100]
            print(f"📝 Text: {text_preview}...")


def main(input_data):
    """Main entry point"""
    workflow_file = input_data.get('workflow_file')
    user_id = input_data.get('userId')
    headless = input_data.get('options', {}).get('headless', False)
    
    if not workflow_file:
        raise ValueError('workflow_file is required')
    
    player = WorkflowPlayer(workflow_file, user_id=user_id)
    player.play(headless=headless)
    
    return {
        'workflow_name': player.workflow['name'],
        'steps_executed': player.workflow['total_steps'],
        'success': True
    }


if __name__ == "__main__":
    import sys
    
    try:
        # Read input
        input_data = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
        
        # Process
        result = main(input_data)
        
        # Output
        print(json.dumps({
            'success': True,
            'result': result,
            'error': None
        }))
    except Exception as e:
        import traceback
        traceback.print_exc()
        print(json.dumps({
            'success': False,
            'result': None,
            'error': str(e)
        }), file=sys.stderr)
        sys.exit(1)
