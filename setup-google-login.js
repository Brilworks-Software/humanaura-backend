import BrowserController from './src/services/browser-controller.js';

async function setupGoogleLogin() {
  console.log('\n🔐 Google Account Setup for Automation\n');
  console.log('='.repeat(80));
  console.log('\n⚠️  IMPORTANT: You need to log in ONCE manually\n');
  console.log('After logging in, your session will be saved and you won\'t need to log in again.\n');
  console.log('='.repeat(80));
  
  const browser = new BrowserController({
    userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
    headless: false,
    debug: false
  });
  
  try {
    console.log('\n⏳ Starting browser...\n');
    await browser.start();
    
    console.log('📍 Opening Google login page...\n');
    await browser.goto('https://accounts.google.com');
    
    console.log('='.repeat(80));
    console.log('\n🖱️  MANUAL STEPS REQUIRED:\n');
    console.log('1. ✅ Log in with your email: manthan.t@brilworks.com');
    console.log('2. ✅ Complete any 2FA/verification if required');
    console.log('3. ✅ Click "Stay signed in" if prompted');
    console.log('4. ⏳ Wait - Do NOT close the browser manually\n');
    console.log('After successful login, the script will verify and save your session.\n');
    console.log('='.repeat(80));
    
    // Wait 2 minutes for manual login
    console.log('\n⏰ Waiting 2 minutes for you to complete login...\n');
    
    for (let i = 120; i > 0; i -= 10) {
      await browser.page.waitForTimeout(10000);
      const url = browser.getCurrentUrl();
      
      // Check if login successful
      if (url.includes('myaccount.google.com') || url.includes('google.com') && !url.includes('accounts.google.com')) {
        console.log('\n✅ Login detected! Verifying...\n');
        break;
      }
      
      if (i > 10) {
        console.log(`   ⏳ ${i} seconds remaining...`);
      }
    }
    
    // Verify login
    await browser.goto('https://myaccount.google.com');
    await browser.page.waitForTimeout(3000);
    
    const finalUrl = browser.getCurrentUrl();
    const isLoggedIn = finalUrl.includes('myaccount.google.com') && 
                       !finalUrl.includes('signin');
    
    console.log('\n' + '='.repeat(80));
    
    if (isLoggedIn) {
      console.log('\n✅ SUCCESS! Your Google account is now logged in.\n');
      console.log('📊 Session Details:');
      console.log(`   URL: ${finalUrl}`);
      console.log(`   Profile: Profile 3`);
      console.log(`   Email: manthan.t@brilworks.com\n`);
      
      // Take verification screenshot
      await browser.screenshot('/tmp/google-logged-in.png');
      console.log('📸 Screenshot saved: /tmp/google-logged-in.png\n');
      
      console.log('✅ Your cookies and session are now saved!');
      console.log('✅ Future automation runs will use this logged-in session.');
      console.log('✅ You won\'t need to log in again!\n');
    } else {
      console.log('\n⚠️  Login not detected or incomplete.\n');
      console.log('Current URL:', finalUrl);
      console.log('\nPlease try running this script again and complete the login process.\n');
    }
    
    console.log('='.repeat(80));
    console.log('\n⏳ Browser will stay open for 10 more seconds...\n');
    
    await browser.page.waitForTimeout(10000);
    await browser.close();
    
    console.log('✅ Setup complete! Browser closed.\n');
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    try {
      await browser.close();
    } catch (e) {}
    process.exit(1);
  }
}

setupGoogleLogin();
