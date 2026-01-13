import BrowserController from './src/services/browser-controller.js';

async function verifyGoogleLogin() {
  console.log('\n🔍 Google Login Verification Test\n');
  console.log('='.repeat(80));
  
  const browser = new BrowserController({
    userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
    headless: false,
    debug: true
  });
  
  try {
    console.log('\n⏳ Starting browser with Profile 3...\n');
    await browser.start();
    
    // Navigate to Google Account page
    console.log('📍 Navigating to Google Account page...\n');
    await browser.goto('https://myaccount.google.com');
    
    // Wait for page to load
    await browser.page.waitForTimeout(3000);
    
    // Take screenshot
    await browser.screenshot('/tmp/google-login-check.png');
    console.log('📸 Screenshot saved: /tmp/google-login-check.png\n');
    
    // Check if logged in
    const pageUrl = browser.getCurrentUrl();
    const pageTitle = await browser.page.title();
    
    console.log('='.repeat(80));
    console.log('\n📊 Login Status:\n');
    console.log(`   Current URL: ${pageUrl}`);
    console.log(`   Page Title: ${pageTitle}`);
    
    // Check for login indicators
    const isLoggedIn = pageUrl.includes('myaccount.google.com') && 
                       !pageUrl.includes('signin') && 
                       !pageUrl.includes('accounts.google.com/v3/signin');
    
    if (isLoggedIn) {
      console.log('\n   ✅ STATUS: LOGGED IN');
      
      // Try to get email from page
      try {
        const email = await browser.page.evaluate(() => {
          // Try multiple selectors
          const emailElement = document.querySelector('[data-email]') ||
                             document.querySelector('[aria-label*="email"]') ||
                             document.querySelector('[data-name]');
          return emailElement ? emailElement.textContent || emailElement.getAttribute('data-email') : null;
        });
        
        if (email) {
          console.log(`   📧 Email: ${email}`);
        }
      } catch (e) {
        console.log('   📧 Email: (visible in browser)');
      }
      
      console.log('\n   ✅ Cookies are working!');
      console.log('   ✅ Session is preserved!');
      console.log('   ✅ Profile data loaded successfully!\n');
    } else {
      console.log('\n   ❌ STATUS: NOT LOGGED IN');
      console.log('   ⚠️  You may need to log in manually first\n');
    }
    
    console.log('='.repeat(80));
    console.log('\n⏳ Browser will stay open for 20 seconds...');
    console.log('   👀 Check the browser window to verify your login status\n');
    
    await browser.page.waitForTimeout(20000);
    
    await browser.close();
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    try {
      await browser.close();
    } catch (e) {}
    process.exit(1);
  }
}

verifyGoogleLogin();
