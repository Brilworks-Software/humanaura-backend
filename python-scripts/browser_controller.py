#!/usr/bin/env python3
"""
Browser Controller using Selenium
Handles all Chrome browser interactions
"""
import time
import json
from selenium import webdriver
from selenium.webdriver.common.by import By
from selenium.webdriver.common.keys import Keys
from selenium.webdriver.support.ui import WebDriverWait
from selenium.webdriver.support import expected_conditions as EC
from selenium.webdriver.chrome.service import Service
from selenium.common.exceptions import TimeoutException, NoSuchElementException
from webdriver_manager.chrome import ChromeDriverManager


class BrowserController:
    """
    Selenium-based browser controller with anti-detection features
    """
    
    def __init__(self, user_id=None, headless=False, debug=False):
        self.user_id = user_id
        self.headless = headless
        self.debug = debug
        self.driver = None
        self.wait = None
        
    def start(self):
        """Initialize Chrome browser with anti-detection"""
        if self.debug:
            print(f"🚀 Starting Chrome browser (headless={self.headless})")
        
        # Use standard Selenium ChromeOptions
        options = webdriver.ChromeOptions()
        
        if self.headless:
            options.add_argument('--headless=new')
        
        # Anti-detection arguments
        options.add_argument('--no-sandbox')
        options.add_argument('--disable-dev-shm-usage')
        options.add_argument('--disable-blink-features=AutomationControlled')
        options.add_argument('--disable-infobars')
        options.add_argument('--window-size=1920,1080')
        
        # User agent
        options.add_argument('--user-agent=Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36')
        
        # Experimental options (use correct format)
        options.add_experimental_option("excludeSwitches", ["enable-automation"])
        options.add_experimental_option('useAutomationExtension', False)
        
        # Initialize driver with webdriver-manager
        from selenium.webdriver.chrome.service import Service
        from webdriver_manager.chrome import ChromeDriverManager
        
        service = Service(ChromeDriverManager().install())
        self.driver = webdriver.Chrome(service=service, options=options)
        
        # Remove webdriver property
        self.driver.execute_script("Object.defineProperty(navigator, 'webdriver', {get: () => undefined})")
        
        # Set implicit wait
        self.driver.implicitly_wait(10)
        self.wait = WebDriverWait(self.driver, 10)
        
        if self.debug:
            print("✅ Browser started successfully")
    
    def goto(self, url):
        """Navigate to URL"""
        if not url.startswith('http'):
            url = f'https://{url}'
        
        if self.debug:
            print(f"🌐 Navigating to: {url}")
        
        self.driver.get(url)
        time.sleep(1)  # Wait for page load
        
        return {
            'url': self.driver.current_url,
            'title': self.driver.title
        }
    
    def click(self, selector, timeout=10):
        """Click element by CSS selector"""
        if self.debug:
            print(f"🖱️  Clicking: {selector}")
        
        try:
            element = WebDriverWait(self.driver, timeout).until(
                EC.element_to_be_clickable((By.CSS_SELECTOR, selector))
            )
            
            # Scroll into view
            self.driver.execute_script("arguments[0].scrollIntoView(true);", element)
            time.sleep(0.3)
            
            # Click
            element.click()
            time.sleep(0.5)
            
            return {'success': True, 'selector': selector}
        except Exception as e:
            return {'success': False, 'error': str(e), 'selector': selector}
    
    def fill(self, selector, value, timeout=10):
        """Fill input field"""
        if self.debug:
            print(f"⌨️  Filling {selector} with: {value[:50]}...")
        
        try:
            element = WebDriverWait(self.driver, timeout).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, selector))
            )
            
            # Scroll into view
            self.driver.execute_script("arguments[0].scrollIntoView({block: 'center'});", element)
            time.sleep(0.3)
            
            # Clear and fill
            element.clear()
            time.sleep(0.1)
            element.send_keys(value)
            
            # Trigger events
            self.driver.execute_script("""
                arguments[0].dispatchEvent(new Event('input', { bubbles: true }));
                arguments[0].dispatchEvent(new Event('change', { bubbles: true }));
            """, element)
            
            time.sleep(0.3)
            
            # Verify the value was actually set
            actual_value = element.get_attribute('value')
            if actual_value != value:
                if self.debug:
                    print(f"⚠️  Warning: Expected '{value}' but got '{actual_value}'")
            
            return {'success': True, 'selector': selector, 'value_set': actual_value}
        except Exception as e:
            return {'success': False, 'error': str(e), 'selector': selector}
    
    def get_text(self, selector=None, timeout=5):
        """Get text content from element or entire page"""
        try:
            if selector:
                element = WebDriverWait(self.driver, timeout).until(
                    EC.presence_of_element_located((By.CSS_SELECTOR, selector))
                )
                return element.text
            else:
                # Get entire page text
                return self.driver.find_element(By.TAG_NAME, 'body').text
        except Exception as e:
            return f"Error getting text: {str(e)}"
    
    def screenshot(self, filename=None):
        """Take screenshot"""
        if filename:
            self.driver.save_screenshot(filename)
            return {'success': True, 'filename': filename}
        else:
            # Return base64
            screenshot_base64 = self.driver.get_screenshot_as_base64()
            return {'success': True, 'base64': screenshot_base64}
    
    def execute_script(self, script):
        """Execute JavaScript"""
        return self.driver.execute_script(script)
    
    def get_current_url(self):
        """Get current URL"""
        return self.driver.current_url
    
    def get_page_source(self):
        """Get page HTML source"""
        return self.driver.page_source
    
    def find_elements(self, selector):
        """Find all elements matching selector"""
        try:
            elements = self.driver.find_elements(By.CSS_SELECTOR, selector)
            return [
                {
                    'tag': el.tag_name,
                    'text': el.text[:100],
                    'visible': el.is_displayed()
                }
                for el in elements[:20]  # Limit to 20
            ]
        except Exception as e:
            return []
    
    def wait_for_element(self, selector, timeout=10):
        """Wait for element to be present"""
        try:
            element = WebDriverWait(self.driver, timeout).until(
                EC.presence_of_element_located((By.CSS_SELECTOR, selector))
            )
            return {'success': True, 'found': True}
        except TimeoutException:
            return {'success': False, 'found': False, 'error': 'Timeout'}
    
    def get_dom_structure(self):
        """
        Get simplified DOM structure for AI analysis.
        Extracts interactive elements with their selectors and attributes.
        """
        script = """
        function getSimplifiedDOM() {
            const interactive = document.querySelectorAll('a, button, input, select, textarea, [role="button"], [role="link"]');
            let output = [];
            
            interactive.forEach(el => {
                if (!el.offsetParent) return; // Skip hidden elements
                
                let info = [];
                let tagName = el.tagName.toLowerCase();
                let type = el.type || '';
                let id = el.id ? `#${el.id}` : '';
                let name = el.name ? `[name="${el.name}"]` : '';
                let role = el.getAttribute('role');
                let placeholder = el.placeholder ? `[placeholder="${el.placeholder}"]` : '';
                let text = (el.innerText || el.value || '').substring(0, 50).replace(/\\s+/g, ' ').trim();
                let href = el.href ? `(href: ${el.href})` : '';
                
                // Build robust selector
                let selector = '';
                if (el.id) selector = `#${el.id}`;
                else if (el.name) selector = `${tagName}[name="${el.name}"]`;
                else if (el.className) selector = `${tagName}.${el.className.split(' ').join('.')}`;
                else selector = tagName;
                
                info.push(`${tagName}${id}${name}${placeholder}`);
                if (text) info.push(`"${text}"`);
                if (role) info.push(`role=${role}`);
                if (href && !href.includes('javascript:')) info.push(href);
                
                output.push(`${info.join(' ')}  -->  ${selector}`);
            });
            
            return output.join('\\n');
        }
        return getSimplifiedDOM();
        """
        try:
            return self.driver.execute_script(script)
        except Exception as e:
            return f"Error extracting DOM: {str(e)}"

    def close(self):
        """Close browser"""
        if self.driver:
            if self.debug:
                print("🔴 Closing browser")
            self.driver.quit()
            self.driver = None


if __name__ == "__main__":
    # Test the browser controller
    browser = BrowserController(debug=True)
    
    try:
        browser.start()
        result = browser.goto('https://www.google.com')
        print(f"Navigated to: {result['title']}")
        
        # Take screenshot
        browser.screenshot('test_screenshot.png')
        print("Screenshot saved")
        
    finally:
        browser.close()
