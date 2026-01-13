import BrowserController from './src/services/browser-controller.js';

async function testBrilworksAutomation() {
  console.log('\n🚀 Brilworks.com Automation Setup\n');
  console.log('='.repeat(80));
  console.log('\n✅ Using Profile 3 (manthan.t@brilworks.com)');
  console.log('   Email: manthan.t@brilworks.com');
  console.log('   Status: Pre-signed in and ready\n');
  console.log('='.repeat(80) + '\n');
  
  // Use Profile 3 (brilworks.com) for automation
  const browser = new BrowserController({
    userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
    headless: false,
    debug: true
  });
  
  try {
    console.log('🔄 Initializing automation...\n');
    await browser.start();
    
    console.log('\n✨ Browser initialized with brilworks.com profile');
    console.log('   Your account credentials are already loaded');
    console.log('   You are ready to automate brilworks.com tasks\n');
    
    // Example: Navigate to brilworks.com
    console.log('📍 Navigating to brilworks.com...\n');
    const result = await browser.goto('https://brilworks.com');
    
    console.log(`✅ Navigation successful: ${result.title}`);
    console.log(`   URL: ${result.url}\n`);
    
    // Take a screenshot to show the profile is loaded
    await browser.screenshot('/tmp/brilworks-profile-test.png');
    console.log('📸 Screenshot saved: /tmp/brilworks-profile-test.png\n');
    
    // Keep browser open for inspection
    console.log('⏳ Browser will stay open for 15 seconds...');
    console.log('   👀 Check the browser window to verify you are logged in\n');
    
    await new Promise(resolve => setTimeout(resolve, 15000));
    
    console.log('\n🔴 Closing browser...\n');
    await browser.close();
    
    console.log('='.repeat(80));
    console.log('\n✅ AUTOMATION READY!\n');
    console.log('You can now use Profile 3 for all brilworks.com automation.');
    console.log('Your account is pre-loaded and ready to use.\n');
    console.log('📝 Usage example:');
    console.log(`
const browser = new BrowserController({
  userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
  headless: false
});

await browser.start();
await browser.goto('https://brilworks.com');
// ... perform automation tasks
await browser.close();
    `);
    console.log('='.repeat(80) + '\n');
    
  } catch (error) {
    console.error('\n❌ Error:', error.message);
    try {
      await browser.close();
    } catch (e) {}
    process.exit(1);
  }
}

testBrilworksAutomation();
