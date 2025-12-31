#!/usr/bin/env python3
"""
Browser Controller using Playwright
Handles all browser interactions with bundled Chromium
"""
import time
import json
import base64
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeoutError


class BrowserController:
    """
    Playwright-based browser controller (no external Chrome required)
    """
    
    def __init__(self, user_id=None, headless=False, debug=False):
        self.user_id = user_id
        self.headless = headless
        self.debug = debug
        self.playwright = None
        self.browser = None
        self.context = None
        self.page = None
        
    def start(self):
        """Initialize Chromium browser with Playwright"""
        # Force headless if no DISPLAY environment variable (production server)
        import os
        if not os.environ.get('DISPLAY'):
            if not self.headless and self.debug:
                print("⚠️  No DISPLAY detected, forcing headless mode")
            self.headless = True
        
        if self.debug:
            print(f"🚀 Starting Chromium browser (headless={self.headless})")
        
        # Start Playwright
        self.playwright = sync_playwright().start()
        
        # Launch browser with anti-detection settings
        self.browser = self.playwright.chromium.launch(
            headless=self.headless,
            args=[
                '--no-sandbox',
                '--disable-dev-shm-usage',
                '--disable-blink-features=AutomationControlled'
            ]
        )
        
        # Create context with anti-detection settings
        self.context = self.browser.new_context(
            viewport={'width': 1920, 'height': 1080},
            user_agent='Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36'
        )
        
        # Create page
        self.page = self.context.new_page()
        
        # Remove webdriver property
        self.page.add_init_script("""
            Object.defineProperty(navigator, 'webdriver', {
                get: () => undefined
            });
        """)
        
        # Set default timeout
        self.page.set_default_timeout(30000)
        
        if self.debug:
            print("✅ Browser started successfully")
    
    def goto(self, url):
        """Navigate to URL"""
        if not url.startswith('http'):
            url = f'https://{url}'
        
        if self.debug:
            print(f"🌐 Navigating to: {url}")
        
        try:
            self.page.goto(url, wait_until='domcontentloaded')
            time.sleep(1)
            return {
                'url': self.page.url,
                'title': self.page.title()
            }
        except Exception as e:
            return {'success': False, 'error': str(e), 'url': url}
    
    def click(self, selector, timeout=10000):
        """Click element by CSS selector"""
        if self.debug:
            print(f"🖱️  Clicking: {selector}")
        
        try:
            self.page.wait_for_selector(selector, timeout=timeout)
            self.page.locator(selector).scroll_into_view_if_needed()
            time.sleep(0.3)
            self.page.click(selector)
            time.sleep(0.5)
            return {'success': True, 'selector': selector}
        except Exception as e:
            return {'success': False, 'error': str(e), 'selector': selector}
    
    def fill(self, selector, value, timeout=10000):
        """Fill input field"""
        if self.debug:
            print(f"⌨️  Filling {selector} with: {value[:50]}...")
        
        try:
            self.page.wait_for_selector(selector, timeout=timeout)
            self.page.locator(selector).scroll_into_view_if_needed()
            time.sleep(0.3)
            
            # Clear and fill
            self.page.fill(selector, '')
            time.sleep(0.1)
            self.page.fill(selector, value)
            time.sleep(0.3)
            
            # Verify value
            actual_value = self.page.input_value(selector)
            if actual_value != value and self.debug:
                print(f"⚠️  Warning: Expected '{value}' but got '{actual_value}'")
            
            return {'success': True, 'selector': selector, 'value_set': actual_value}
        except Exception as e:
            return {'success': False, 'error': str(e), 'selector': selector}
    
    def get_text(self, selector=None):
        """Get text content"""
        try:
            if selector:
                return self.page.locator(selector).text_content()
            else:
                return self.page.locator('body').text_content()
        except Exception as e:
            return f"Error: {str(e)}"
    
    def screenshot(self, filename=None):
        """Take screenshot"""
        try:
            if filename:
                self.page.screenshot(path=filename)
                return {'success': True, 'filename': filename}
            else:
                screenshot_bytes = self.page.screenshot()
                screenshot_base64 = base64.b64encode(screenshot_bytes).decode('utf-8')
                return {'success': True, 'base64': screenshot_base64}
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def execute_script(self, script):
        """Execute JavaScript"""
        return self.page.evaluate(script)
    
    def get_current_url(self):
        """Get current URL"""
        return self.page.url
    
    def get_page_source(self):
        """Get page HTML source"""
        return self.page.content()
    
    def get_dom_structure(self):
        """Get simplified DOM structure"""
        try:
            dom_script = """
                () => {
                    const elements = document.querySelectorAll('a, button, input, textarea, select');
                    return Array.from(elements).slice(0, 50).map(el => ({
                        tag: el.tagName.toLowerCase(),
                        type: el.type || '',
                        id: el.id || '',
                        class: el.className || '',
                        text: el.textContent?.trim().substring(0, 50) || '',
                        placeholder: el.placeholder || '',
                        name: el.name || '',
                        visible: el.offsetParent !== null
                    }));
                }
            """
            return self.page.evaluate(dom_script)
        except Exception as e:
            return []
    
    def find_elements(self, selector):
        """Find elements"""
        try:
            elements = self.page.locator(selector).all()
            return [
                {
                    'tag': el.evaluate('el => el.tagName.toLowerCase()'),
                    'text': (el.text_content() or '')[:100],
                    'visible': el.is_visible()
                }
                for el in elements[:20]
            ]
        except Exception as e:
            return []
    
    def wait_for_element(self, selector, timeout=10000):
        """Wait for element"""
        try:
            self.page.wait_for_selector(selector, timeout=timeout)
            return {'success': True, 'found': True}
        except PlaywrightTimeoutError:
            return {'success': False, 'found': False, 'error': 'Timeout'}
    
    def close(self):
        """Close browser"""
        if self.debug:
            print("🔴 Closing browser")
        
        try:
            if self.page:
                self.page.close()
            if self.context:
                self.context.close()
            if self.browser:
                self.browser.close()
            if self.playwright:
                self.playwright.stop()
        except Exception as e:
            if self.debug:
                print(f"⚠️  Error closing browser: {e}")
