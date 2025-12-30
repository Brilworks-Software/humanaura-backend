#!/usr/bin/env python3
"""
Main Browser Agent
Orchestrates browser automation and decision making
"""
import sys
import json
import time
from browser_controller import BrowserController


class BrowserAgent:
    """
    Main agent that controls browser and executes tasks
    """
    
    def __init__(self, user_id, goal, options=None):
        self.user_id = user_id
        self.goal = goal
        self.options = options or {}
        self.browser = None
        self.action_history = []
        self.status = 'initialized'
        
    def send_update(self, event_type, data=None):
        """Send update to Node.js via stdout"""
        update = {
            'type': event_type,
            'data': data or {},
            'timestamp': time.time()
        }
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
            
            # Execute goal
            self.status = 'running'
            result = self.execute_goal()
            
            # Complete
            self.status = 'completed'
            self.send_update('task_completed', {
                'message': 'Task completed successfully',
                'result': result
            })
            
            return {
                'success': True,
                'result': result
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
            # Cleanup
            if self.browser:
                time.sleep(2)  # Brief pause to see final state
                self.browser.close()
    
    def execute_goal(self):
        """
        Execute the user's goal
        For now, this is a simple implementation
        Later, this will integrate with Gemini for decision making
        """
        goal_lower = self.goal.lower()
        
        # Check for login/auto-login requests
        if 'login' in goal_lower or 'sign in' in goal_lower:
            return self.execute_login_task()
        # Simple goal parsing (will be replaced with AI)
        elif 'google' in goal_lower or 'search' in goal_lower:
            return self.execute_search_task()
        elif 'navigate' in goal_lower or 'go to' in goal_lower or 'open' in goal_lower:
            return self.execute_navigation_task()
        else:
            # Default: try to parse as navigation
            return self.execute_navigation_task()
    
    def execute_login_task(self):
        """Execute login task using saved credentials"""
        from session_manager import SessionManager
        
        # Extract domain from goal
        words = self.goal.split()
        domain = None
        
        for word in words:
            if '.' in word or 'http' in word:
                domain = word.replace('https://', '').replace('http://', '').replace('www.', '')
                break
        
        if not domain:
            # Try to extract from common patterns
            if 'gmail' in self.goal.lower() or 'google' in self.goal.lower():
                domain = 'google.com'
            else:
                return {
                    'success': False,
                    'error': 'Could not determine domain to login to'
                }
        
        self.send_update('action_executing', {
            'action': 'auto_login',
            'domain': domain
        })
        
        # Navigate to domain first
        url = f'https://{domain}' if not domain.startswith('http') else domain
        self.browser.goto(url)
        time.sleep(2)
        
        # Attempt auto-login
        session_manager = SessionManager(user_id=self.user_id)
        result = session_manager.auto_login(self.browser, domain)
        
        self.send_update('action_complete', {
            'action': 'auto_login',
            'result': result
        })
        
        if result.get('success'):
            # Wait for login to complete
            time.sleep(3)
            
            return {
                'success': True,
                'message': result.get('message'),
                'url': self.browser.get_current_url(),
                'logged_in': True
            }
        else:
            return {
                'success': False,
                'error': result.get('error'),
                'url': self.browser.get_current_url()
            }
    
    
    def execute_navigation_task(self):
        """Execute simple navigation task"""
        # Extract URL from goal
        words = self.goal.split()
        url = None
        
        for word in words:
            if '.' in word or 'http' in word:
                url = word
                break
        
        if not url:
            url = 'https://www.google.com'
        
        self.send_update('action_executing', {
            'action': 'goto',
            'url': url
        })
        
        result = self.browser.goto(url)
        
        self.send_update('action_complete', {
            'action': 'goto',
            'result': result
        })
        
        # Get page text
        page_text = self.browser.get_text()
        
        return {
            'url': result['url'],
            'title': result['title'],
            'page_text': page_text[:500]  # First 500 chars
        }
    
    def execute_search_task(self):
        """Execute search task"""
        # Navigate to Google
        self.send_update('action_executing', {
            'action': 'goto',
            'url': 'https://www.google.com'
        })
        
        self.browser.goto('https://www.google.com')
        time.sleep(1)
        
        # Extract search query from goal
        query = self.goal.replace('search for', '').replace('google', '').strip()
        if not query:
            query = 'AI news'
        
        # Fill search box
        self.send_update('action_executing', {
            'action': 'fill',
            'selector': 'textarea[name="q"]',
            'value': query
        })
        
        self.browser.fill('textarea[name="q"]', query)
        time.sleep(0.5)
        
        # Press Enter
        self.send_update('action_executing', {
            'action': 'submit',
            'message': 'Submitting search'
        })
        
        self.browser.execute_script("""
            document.querySelector('textarea[name="q"]').form.submit();
        """)
        
        time.sleep(2)
        
        # Get results
        page_text = self.browser.get_text()
        
        self.send_update('action_complete', {
            'action': 'search',
            'query': query
        })
        
        return {
            'query': query,
            'url': self.browser.get_current_url(),
            'results': page_text[:1000]
        }
    
    def execute_action(self, action):
        """
        Execute a single browser action
        This will be used when integrating with Gemini for decision making
        """
        action_type = action.get('type')
        data = action.get('data', {})
        
        self.send_update('action_executing', {
            'action': action_type,
            'data': data
        })
        
        result = None
        
        if action_type == 'goto':
            result = self.browser.goto(data['url'])
        elif action_type == 'click':
            result = self.browser.click(data['selector'])
        elif action_type == 'fill':
            result = self.browser.fill(data['selector'], data['value'])
        elif action_type == 'screenshot':
            result = self.browser.screenshot(data.get('filename'))
        elif action_type == 'get_text':
            text = self.browser.get_text(data.get('selector'))
            result = {'text': text}
        else:
            result = {'error': f'Unknown action type: {action_type}'}
        
        self.send_update('action_complete', {
            'action': action_type,
            'result': result
        })
        
        self.action_history.append({
            'action': action,
            'result': result,
            'timestamp': time.time()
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
        # Read input from command line argument
        input_data = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {}
        
        # Run agent
        result = main(input_data)
        
        # Output final result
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
