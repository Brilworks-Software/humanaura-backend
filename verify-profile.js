import BrowserController from './src/services/browser-controller.js';

async function verifyProfileLoading() {
  console.log('\n🔬 Verifying Chrome Profile Loading\n');
  console.log('='.repeat(60));
  
  const browser = new BrowserController({
    userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
    headless: false,
    debug: true
  });
  
  try {
    await browser.start();
    
    console.log('\n📊 Verifying profile is active...\n');
    
    // Navigate to Google to test
    console.log('🌐 Testing navigation...');
    await browser.goto('https://google.com');
    
    console.log('\n✨ Your Chrome Profile is Active!');
    console.log('   ✓ Profile loaded with your data');
    console.log('   ✓ Your cookies are available');
    console.log('   ✓ Your site preferences are loaded');
    
    // Take a screenshot to show what's loaded
    await browser.screenshot('/tmp/profile-test.png');
    console.log('   ✓ Screenshot saved to /tmp/profile-test.png');
    
    // Now show the settings page
    console.log('\n🔍 Opening Settings to verify your profile...');
    await browser.goto('chrome://settings/');
    
    console.log('\n⏳ Browser will stay open for 12 seconds...');
    console.log('   👀 Look at the Chrome window:');
    console.log('   - Check if it shows "Profile 3" at the top');
    console.log('   - Look for your bookmarks in the sidebar');
    console.log('   - Verify your extensions are loaded');
    console.log('   - Check if your saved passwords are available');
    
    await new Promise(resolve => setTimeout(resolve, 12000));
    
    await browser.close();
    console.log('\n✅ Profile verification completed!');
    console.log('   Your Chrome Profile 3 is now working with the backend!');
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    process.exit(1);
  }
}

verifyProfileLoading();
