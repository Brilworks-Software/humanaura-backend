#!/usr/bin/env python3
"""
Test auto-login functionality
Run with: python3 test_autologin.py
"""
import sys
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent))

from browser_controller import BrowserController
from session_manager import SessionManager


def test_save_and_login():
    """Test saving credentials and auto-login"""
    print("=" * 60)
    print("AUTO-LOGIN TEST")
    print("=" * 60)
    
    # Step 1: Save test credentials
    print("\n1. Saving test credentials for google.com...")
    sm = SessionManager(user_id='test_user')
    
    # You should replace these with real credentials for testing
    sm.save_credentials('google.com', 'your_email@gmail.com', 'your_password')
    print("✅ Credentials saved")
    
    # Step 2: Test retrieval
    print("\n2. Retrieving credentials...")
    creds = sm.get_credentials('google.com')
    if creds:
        print(f"✅ Retrieved: {creds['email']}")
    else:
        print("❌ No credentials found")
        return False
    
    # Step 3: Test auto-login
    print("\n3. Testing auto-login...")
    browser = BrowserController(user_id='test_user', debug=True)
    
    try:
        browser.start()
        
        # Navigate to Gmail
        print("Navigating to Gmail...")
        browser.goto('https://accounts.google.com')
        
        import time
        time.sleep(2)
        
        # Attempt auto-login
        print("Attempting auto-login...")
        result = sm.auto_login(browser, 'google.com')
        
        if result.get('success'):
            print(f"✅ {result.get('message')}")
            time.sleep(5)  # Wait to see if login worked
            
            current_url = browser.get_current_url()
            print(f"Current URL: {current_url}")
            
            if 'myaccount' in current_url or 'mail.google.com' in current_url:
                print("✅ Login appears successful!")
                return True
            else:
                print("⚠️  Login may not have completed")
                return False
        else:
            print(f"❌ Auto-login failed: {result.get('error')}")
            return False
            
    finally:
        print("\nClosing browser in 5 seconds...")
        import time
        time.sleep(5)
        browser.close()


def test_with_agent():
    """Test auto-login via agent"""
    print("\n\n" + "=" * 60)
    print("AGENT AUTO-LOGIN TEST")
    print("=" * 60)
    
    from agent import BrowserAgent
    
    try:
        agent = BrowserAgent(
            user_id='test_user',
            goal='Login to google.com using saved credentials',
            options={'headless': False}
        )
        
        result = agent.run()
        
        if result.get('success'):
            print("✅ Agent auto-login test passed!")
            print(f"Result: {result}")
            return True
        else:
            print(f"❌ Agent auto-login failed: {result.get('error')}")
            return False
            
    except Exception as e:
        print(f"❌ Test failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


if __name__ == "__main__":
    print("\n🔐 AUTO-LOGIN TEST SUITE\n")
    
    print("⚠️  IMPORTANT: Update this script with real credentials before running!")
    print("   Edit test_autologin.py and replace 'your_email@gmail.com' and 'your_password'\n")
    
    # Test 1: Direct auto-login
    test1_passed = test_save_and_login()
    
    # Test 2: Via agent
    test2_passed = test_with_agent()
    
    # Summary
    print("\n" + "=" * 60)
    print("TEST SUMMARY")
    print("=" * 60)
    print(f"Direct Auto-Login: {'✅ PASSED' if test1_passed else '❌ FAILED'}")
    print(f"Agent Auto-Login:  {'✅ PASSED' if test2_passed else '❌ FAILED'}")
    print("=" * 60)
