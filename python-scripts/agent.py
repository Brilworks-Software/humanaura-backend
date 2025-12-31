#!/usr/bin/env python3
"""
Main Browser Agent
Orchestrates browser automation and decision making using Gemini AI
"""
import sys
import json
import time
import os
from pathlib import Path
from browser_controller import BrowserController
from gemini_client import GeminiClient


class BrowserAgent:
    """
    Main agent that controls browser and executes tasks using AI
    """
    
    def __init__(self, user_id, goal, options=None):
        self.user_id = user_id
        self.goal = goal
        self.options = options or {}
        self.credentials_data = options.get('credentials', {}) if options else {}  # Credentials passed from Node.js
        self.session_id = options.get('sessionId', f'session-{int(time.time() * 1000)}')
        self.browser = None
        self.gemini = GeminiClient()
        self.action_history = []
        self.status = 'initialized'
        self.max_steps = 30
        
        # Setup screenshot directory
        self.screenshot_dir = Path(__file__).parent.parent / 'public' / 'screenshots'
        self.screenshot_dir.mkdir(parents=True, exist_ok=True)
        self.screenshot_path = self.screenshot_dir / f'{self.session_id}.png'
        
    def send_update(self, event_type, data=None):
        """Send update to Node.js via stdout"""
        update = {
            'type': event_type,
            'timestamp': time.time()
        }
        if data:
            update.update(data)
        print(json.dumps(update), flush=True)
    
    def run(self):
        """Main agent execution loop"""
        try:
            # Initialize browser
            self.send_update('initializing', {'message': 'Starting browser...'})
            
            headless = self.options.get('headless', False)
            self.browser = BrowserController(
                user_id=self.user_id,
                headless=headless,
                debug=True
            )
            self.browser.start()
            
            self.send_update('browser_started', {
                'message': 'Browser started successfully'
            })
            
            # Start AI loop
            self.status = 'running'
            
            # Initial navigation if needed
            if 'http' not in self.browser.get_current_url():
                 self.browser.goto('https://www.google.com')
            
            step = 0
            final_result = None
            
            while step < self.max_steps:
                step += 1
                
                # 1. Gather State
                current_url = self.browser.get_current_url()
                
                # Send URL update
                self.send_update('current_url', {'url': current_url})
                
                # Save screenshot to file and send URL
                try:
                    screen_data = self.browser.screenshot(filename=str(self.screenshot_path))
                    if screen_data.get('success'):
                        # Send screenshot URL (relative to public directory)
                        screenshot_url = f'/screenshots/{self.session_id}.png?t={int(time.time() * 1000)}'
                        self.send_update('browser_screenshot', {'screenshotUrl': screenshot_url})
                except Exception as e:
                    print(f"⚠️ Screenshot failed: {e}", file=sys.stderr)

                page_text = self.browser.get_text()
                dom_structure = self.browser.get_dom_structure()
                
                context = {
                    'goal': self.goal,
                    'url': current_url,
                    'page_text': page_text,
                    'dom_structure': dom_structure,
                    'action_history': self.action_history
                }
                
                # 2. Decide (AI)
                self.send_update('thinking', {'message': 'Analyzing page...'})
                decision = self.gemini.decide_next_action(context)
                
                thought = decision.get('thought')
                action = decision.get('action')
                
                self.send_update('thought', {'thought': thought})
                
                # 3. Act
                if action['type'] == 'finish':
                    final_result = action.get('data', {}).get('message', 'Task completed')
                    break
                
                # Check if same action is being repeated (infinite loop detection)
                if len(self.action_history) >= 3:
                    recent_actions = [h['action'] for h in self.action_history[-3:]]
                    current_action_key = f"{action['type']}:{action.get('data', {}).get('selector', '')}:{action.get('data', {}).get('value', '')}"
                    
                    # Count identical recent actions
                    identical_count = sum(1 for a in recent_actions 
                                        if f"{a['type']}:{a.get('data', {}).get('selector', '')}:{a.get('data', {}).get('value', '')}" == current_action_key)
                    
                    if identical_count >= 2:
                        print(f"⚠️  Loop detected: Same action repeated {identical_count} times. Trying alternative...")
                        self.send_update('warning', {'message': 'Loop detected, trying alternative approach'})
                        # Force a different action by adding context
                        context['loop_detected'] = True
                        decision = self.gemini.decide_next_action(context)
                        action = decision.get('action')
                    
                result = self.execute_action(action)
                
                # 4. Update History
                self.action_history.append({
                    'action': action,
                    'result': result,
                    'thought': thought
                })
                
                time.sleep(1) # Brief pause
                
            # Complete
            self.status = 'completed'
            self.send_update('task_completed', {
                'message': 'Task completed',
                'result': final_result
            })
            
            return {
                'success': True,
                'result': final_result
            }
            
        except Exception as e:
            self.status = 'error'
            error_msg = str(e)
            self.send_update('error', {
                'message': error_msg,
                'error': error_msg
            })
            return {
                'success': False,
                'error': error_msg
            }
            
        finally:
            if self.browser:
                time.sleep(2)
                self.browser.close()
            
            # Cleanup screenshot file (optional - keep for debugging)
            # if self.screenshot_path.exists():
            #     self.screenshot_path.unlink()

    def execute_action(self, action):
        """Execute a single browser action"""
        action_type = action.get('type')
        data = action.get('data', {})
        result = None
        
        self.send_update('action_executing', {
            'action': action_type,
            'data': data
        })
        
        try:
            if action_type == 'goto':
                result = self.browser.goto(data.get('url'))
                
            elif action_type == 'click':
                result = self.browser.click(data.get('selector'))
                
            elif action_type == 'fill':
                result = self.browser.fill(data.get('selector'), data.get('value'))
                
            elif action_type == 'scrape':
                # Generic extraction logic could go here
                result = {'content': self.browser.get_text()[:5000]}
                
            elif action_type == 'research_and_synthesize':
                query = data.get('query') or self.goal
                # Perform google search
                self.browser.goto('https://www.google.com')
                self.browser.fill('textarea[name="q"]', query)
                self.browser.driver.execute_script("document.querySelector('textarea[name=\"q\"]').form.submit()")
                time.sleep(3)
                
                # Extract results
                page_text = self.browser.get_text()
                synthesized = self.gemini.synthesize_research([{
                    'title': 'Search Results',
                    'url': self.browser.get_current_url(),
                    'content': page_text
                }])
                result = {'synthesis': synthesized}
                
                # Auto-finish if research done
                self.send_update('research_complete', {'result': synthesized})
                return result
                
            elif action_type == 'auto_login':
                # Use legacy logic for robust login
                from session_manager import SessionManager
                session = SessionManager(self.user_id, credentials_data=self.credentials_data)
                domain = data.get('domain') or self.browser.get_current_url()
                result = session.auto_login(self.browser, domain)
                
            elif action_type == 'wait':
                 time.sleep(int(data.get('ms', 2000)) / 1000)
                 result = {'status': 'waited'}
                 
            else:
                result = {'error': f'Unknown action: {action_type}'}
                
        except Exception as e:
            result = {'success': False, 'error': str(e)}
            
        self.send_update('action_complete', {
            'action': action_type,
            'result': result
        })
        
        return result


def main(input_data):
    """Main entry point"""
    user_id = input_data.get('userId')
    goal = input_data.get('goal')
    options = input_data.get('options', {})
    
    if not goal:
        raise ValueError('goal is required')
    
    agent = BrowserAgent(user_id, goal, options)
    return agent.run()


if __name__ == "__main__":
    try:
        input_data = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
        result = main(input_data)
        print(json.dumps({
            'success': result.get('success', True),
            'result': result.get('result'),
            'error': result.get('error')
        }))
    except Exception as e:
        print(json.dumps({
            'success': False,
            'result': None,
            'error': str(e)
        }), file=sys.stderr)
        sys.exit(1)
