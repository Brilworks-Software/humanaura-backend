import BrowserController from './src/services/browser-controller.js';
import { readdirSync } from 'fs';
import { join } from 'path';

async function extractProfileEmails() {
  console.log('\n📧 Extracting Signed-In Emails from Chrome Profiles\n');
  console.log('='.repeat(80));
  
  const chromePath = '/home/brilworks/.config/google-chrome';
  
  // Get all available profiles
  const profiles = readdirSync(chromePath).filter(item => 
    item.startsWith('Profile') || item === 'Default' || item === 'Guest Profile'
  ).sort();
  
  console.log(`\n🔍 Found ${profiles.length} profiles to scan\n`);
  
  const profileEmails = [];
  
  for (const profile of profiles) {
    const profilePath = join(chromePath, profile);
    
    console.log('─'.repeat(80));
    console.log(`\n🧪 Checking: ${profile}`);
    console.log(`📂 Path: ${profilePath}\n`);
    
    const browser = new BrowserController({
      userDataDir: profilePath,
      headless: true, // Run in headless mode
      debug: false
    });
    
    try {
      await browser.start();
      
      // Navigate to Chrome Settings to see account info
      await browser.goto('chrome://settings/');
      
      // Wait a moment for the page to load
      await new Promise(resolve => setTimeout(resolve, 2000));
      
      // Try to extract email from the settings page
      const emailInfo = await browser.executeScript(() => {
        // Look for email in the DOM
        const emailElements = Array.from(document.querySelectorAll('*')).filter(el => 
          el.textContent && el.textContent.includes('@')
        );
        
        // Get the main account email if visible
        const accountSection = document.querySelector('[class*="account"]') || 
                              document.querySelector('[class*="profile"]');
        
        const emails = new Set();
        
        // Collect all email-like text
        emailElements.forEach(el => {
          const text = el.textContent.trim();
          if (text.includes('@') && text.length < 100) {
            emails.add(text);
          }
        });
        
        return {
          found: emails.size > 0,
          emails: Array.from(emails).slice(0, 3), // Top 3 emails
          pageTitle: document.title,
          accountElement: accountSection ? accountSection.textContent.substring(0, 200) : null
        };
      });
      
      console.log(`   Page Title: ${emailInfo.pageTitle}`);
      
      if (emailInfo.found && emailInfo.emails.length > 0) {
        console.log(`   ✅ Found emails:`);
        emailInfo.emails.forEach((email, i) => {
          // Filter for actual email addresses
          if (email.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)) {
            console.log(`      ${i + 1}. ${email}`);
            profileEmails.push({
              profile,
              email,
              path: profilePath
            });
          }
        });
      } else {
        console.log(`   ⚠️  No signed-in email found (profile may not be signed in)`);
      }
      
      await browser.close();
      console.log('');
      
    } catch (error) {
      console.log(`   ❌ Error: ${error.message}\n`);
      try {
        await browser.close();
      } catch (e) {}
    }
  }
  
  // Summary
  console.log('='.repeat(80));
  console.log('\n📊 EMAIL EXTRACTION SUMMARY\n');
  
  if (profileEmails.length > 0) {
    console.log('✅ Found emails in these profiles:\n');
    profileEmails.forEach((item, i) => {
      console.log(`${i + 1}. ${item.profile}`);
      console.log(`   Email: ${item.email}`);
      console.log(`   Path: ${item.path}\n`);
    });
  } else {
    console.log('ℹ️  No signed-in emails were found.');
    console.log('\nPossible reasons:');
    console.log('  • Profiles are not signed into Chrome');
    console.log('  • Email is not displayed in settings page');
    console.log('  • Chrome account sync is disabled\n');
  }
  
  console.log('='.repeat(80) + '\n');
}

extractProfileEmails().catch(console.error);
