#!/usr/bin/env python3
"""
Test script for Python browser automation
Run with: python3 test_browser_automation.py
"""
import sys
import json
import time
from pathlib import Path

# Add parent directory to path
sys.path.insert(0, str(Path(__file__).parent))

from browser_controller import BrowserController
from session_manager import SessionManager


def test_browser_controller():
    """Test basic browser controller functionality"""
    print("=" * 60)
    print("TEST 1: Browser Controller")
    print("=" * 60)
    
    browser = BrowserController(debug=True)
    
    try:
        # Start browser
        print("\n1. Starting browser...")
        browser.start()
        print("✅ Browser started successfully")
        
        # Navigate to Google
        print("\n2. Navigating to Google...")
        result = browser.goto('https://www.google.com')
        print(f"✅ Navigated to: {result['title']}")
        print(f"   URL: {result['url']}")
        
        # Get page text
        print("\n3. Getting page text...")
        text = browser.get_text()
        print(f"✅ Page text length: {len(text)} characters")
        print(f"   Preview: {text[:100]}...")
        
        # Take screenshot
        print("\n4. Taking screenshot...")
        screenshot_result = browser.screenshot('test_google.png')
        if screenshot_result['success']:
            print(f"✅ Screenshot saved to: {screenshot_result['filename']}")
        
        # Search test
        print("\n5. Performing search...")
        browser.fill('textarea[name="q"]', 'Python Selenium automation')
        print("✅ Search query entered")
        
        browser.execute_script("""
            document.querySelector('textarea[name="q"]').form.submit();
        """)
        print("✅ Search submitted")
        
        time.sleep(2)
        
        current_url = browser.get_current_url()
        print(f"✅ Search results URL: {current_url}")
        
        # Take screenshot of results
        browser.screenshot('test_search_results.png')
        print("✅ Results screenshot saved")
        
        print("\n" + "=" * 60)
        print("✅ Browser Controller Test: PASSED")
        print("=" * 60)
        
        return True
        
    except Exception as e:
        print(f"\n❌ Test failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return False
        
    finally:
        print("\nClosing browser...")
        browser.close()
        print("✅ Browser closed")


def test_session_manager():
    """Test session manager functionality"""
    print("\n\n" + "=" * 60)
    print("TEST 2: Session Manager")
    print("=" * 60)
    
    sm = SessionManager(user_id='test_user_123')
    
    try:
        # Save credentials
        print("\n1. Saving credentials...")
        result = sm.save_credentials('google.com', 'test@example.com', 'test_password_123')
        print(f"✅ Credentials saved: {result}")
        
        # Retrieve credentials
        print("\n2. Retrieving credentials...")
        creds = sm.get_credentials('google.com')
        print(f"✅ Retrieved credentials: email={creds['email']}")
        
        # Test fuzzy matching
        print("\n3. Testing fuzzy domain matching...")
        creds = sm.get_credentials('accounts.google.com')
        if creds:
            print(f"✅ Fuzzy match worked: {creds['email']}")
        else:
            print("❌ Fuzzy match failed")
        
        print("\n" + "=" * 60)
        print("✅ Session Manager Test: PASSED")
        print("=" * 60)
        
        return True
        
    except Exception as e:
        print(f"\n❌ Test failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def test_agent():
    """Test the main agent"""
    print("\n\n" + "=" * 60)
    print("TEST 3: Browser Agent")
    print("=" * 60)
    
    try:
        from agent import BrowserAgent
        
        print("\n1. Creating agent with search task...")
        agent = BrowserAgent(
            user_id='test_user',
            goal='Search for Python automation tutorials',
            options={'headless': False}
        )
        
        print("✅ Agent created")
        
        print("\n2. Running agent...")
        result = agent.run()
        
        if result.get('success'):
            print(f"✅ Agent completed successfully")
            print(f"   Result: {json.dumps(result.get('result', {}), indent=2)}")
        else:
            print(f"❌ Agent failed: {result.get('error')}")
            return False
        
        print("\n" + "=" * 60)
        print("✅ Browser Agent Test: PASSED")
        print("=" * 60)
        
        return True
        
    except Exception as e:
        print(f"\n❌ Test failed: {str(e)}")
        import traceback
        traceback.print_exc()
        return False


def main():
    """Run all tests"""
    print("\n" + "🧪" * 30)
    print("PYTHON BROWSER AUTOMATION TEST SUITE")
    print("🧪" * 30 + "\n")
    
    results = []
    
    # Test 1: Browser Controller
    results.append(("Browser Controller", test_browser_controller()))
    
    # Test 2: Session Manager
    results.append(("Session Manager", test_session_manager()))
    
    # Test 3: Agent (optional - requires browser)
    try:
        results.append(("Browser Agent", test_agent()))
    except Exception as e:
        print(f"\n⚠️  Skipping agent test: {str(e)}")
        results.append(("Browser Agent", None))
    
    # Summary
    print("\n\n" + "=" * 60)
    print("TEST SUMMARY")
    print("=" * 60)
    
    for test_name, result in results:
        if result is True:
            status = "✅ PASSED"
        elif result is False:
            status = "❌ FAILED"
        else:
            status = "⏭️  SKIPPED"
        
        print(f"{test_name:.<40} {status}")
    
    print("=" * 60)
    
    # Overall result
    passed = sum(1 for _, r in results if r is True)
    total = len([r for _, r in results if r is not None])
    
    if passed == total:
        print(f"\n🎉 All tests passed! ({passed}/{total})")
        return 0
    else:
        print(f"\n⚠️  Some tests failed ({passed}/{total})")
        return 1


if __name__ == "__main__":
    sys.exit(main())
