#!/usr/bin/env python3
"""
Session Manager for handling credentials and auto-login
Credentials are now passed from Node.js (which fetches from Supabase)
"""
import os
import json
from pathlib import Path


class SessionManager:
    """
    Manages user sessions and credentials
    Credentials are passed from Node.js backend (which fetches from Supabase)
    """
    
    def __init__(self, user_id=None, credentials_data=None):
        self.user_id = user_id
        self.credentials_data = credentials_data or {}  # Dict of domain -> {email, password}
        # Keep file as fallback for backward compatibility
        self.credentials_file = Path(__file__).parent / 'credentials.json'
    
    def save_credentials(self, domain, email, password):
        """Save credentials for a domain (in-memory only)"""
        # Normalize domain
        domain = domain.replace('https://', '').replace('http://', '').replace('www.', '').lower()
        
        # Save to in-memory credentials
        self.credentials_data[domain] = {
            'email': email,
            'password': password
        }
        
        return {'success': True, 'domain': domain}
    
    def get_credentials(self, domain):
        """Get credentials for a domain"""
        # Normalize domain
        domain = domain.replace('https://', '').replace('http://', '').replace('www.', '').lower()
        
        # First check in-memory credentials (passed from Node.js)
        if domain in self.credentials_data:
            return self.credentials_data[domain]
        
        # Try fuzzy matching in in-memory credentials
        for saved_domain, creds in self.credentials_data.items():
            if domain.endswith(saved_domain) or saved_domain.endswith(domain):
                return creds
        
        # Fallback to file for backward compatibility
        file_creds = self._load_credentials()
        if self.user_id in file_creds and domain in file_creds[self.user_id]:
            return file_creds[self.user_id][domain]
        
        # Try fuzzy matching in file
        if self.user_id in file_creds:
            for saved_domain, creds in file_creds[self.user_id].items():
                if domain.endswith(saved_domain) or saved_domain.endswith(domain):
                    return creds
        
        return None
    
    def auto_login(self, browser, domain):
        """
        Perform auto-login using saved credentials
        
        Args:
            browser: BrowserController instance
            domain: Domain to login to
        
        Returns:
            dict: Success status and message
        """
        creds = self.get_credentials(domain)
        
        if not creds:
            return {
                'success': False,
                'error': f'No credentials found for {domain}'
            }
        
        email = creds['email']
        password = creds['password']
        
        try:
            # Try to find email field
            email_selectors = [
                'input[type="email"]',
                'input[name*="email" i]',
                'input[id*="email" i]',
                'input[name*="user" i]',
                'input[id*="user" i]'
            ]
            
            email_filled = False
            for selector in email_selectors:
                try:
                    result = browser.fill(selector, email, timeout=2)
                    if result.get('success'):
                        email_filled = True
                        break
                except:
                    continue
            
            if not email_filled:
                return {
                    'success': False,
                    'error': 'Could not find email field'
                }
            
            # Check if password field is visible
            import time
            time.sleep(1)
            
            # Try to find and click "Next" button if password not visible
            next_buttons = [
                'button:has-text("Next")',
                'button:has-text("Continue")',
                'button[type="submit"]'
            ]
            
            # Try to find password field
            password_selectors = [
                'input[type="password"]',
                'input[name*="password" i]',
                'input[id*="password" i]'
            ]
            
            password_filled = False
            for selector in password_selectors:
                try:
                    result = browser.fill(selector, password, timeout=2)
                    if result.get('success'):
                        password_filled = True
                        break
                except:
                    continue
            
            if not password_filled:
                return {
                    'success': False,
                    'error': 'Could not find password field'
                }
            
            # Try to find and click login button
            login_selectors = [
                'button[type="submit"]',
                'input[type="submit"]',
                'button:has-text("Sign in")',
                'button:has-text("Log in")',
                'button:has-text("Login")'
            ]
            
            for selector in login_selectors:
                try:
                    result = browser.click(selector, timeout=2)
                    if result.get('success'):
                        time.sleep(2)
                        return {
                            'success': True,
                            'message': f'Logged in to {domain}'
                        }
                except:
                    continue
            
            return {
                'success': False,
                'error': 'Could not find login button'
            }
            
        except Exception as e:
            return {
                'success': False,
                'error': str(e)
            }
    
    def _load_credentials(self):
        """Load credentials from file"""
        if self.credentials_file.exists():
            with open(self.credentials_file, 'r') as f:
                return json.load(f)
        return {}
    
    def _save_credentials(self, credentials):
        """Save credentials to file"""
        with open(self.credentials_file, 'w') as f:
            json.dump(credentials, f, indent=2)


if __name__ == "__main__":
    # Test
    sm = SessionManager(user_id='test_user')
    
    # Save test credentials
    sm.save_credentials('google.com', 'test@example.com', 'password123')
    
    # Retrieve
    creds = sm.get_credentials('google.com')
    print(f"Retrieved: {creds}")
    
    # Fuzzy match
    creds = sm.get_credentials('accounts.google.com')
    print(f"Fuzzy match: {creds}")
