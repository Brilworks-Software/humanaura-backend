import BrowserController from './src/services/browser-controller.js';

async function testClickImprovements() {
  console.log('\n🧪 Testing Click Improvements\n');
  console.log('='.repeat(80));
  
  const browser = new BrowserController({
    userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
    headless: false,
    debug: true
  });
  
  try {
    await browser.start();
    
    // Test 1: Navigate to Keka login page
    console.log('\n📍 Test 1: Navigating to Keka login page...\n');
    await browser.goto('https://www.keka.com/');
    await browser.page.waitForTimeout(2000);
    
    // Click login link
    console.log('\n🖱️  Test 2: Clicking login link...\n');
    const loginResult = await browser.click("a[class='text-secondary text-xs mr-30']");
    console.log('Login link result:', loginResult);
    await browser.page.waitForTimeout(2000);
    
    // Test 3: Click Google sign-in button with text-based selector
    console.log('\n🖱️  Test 3: Trying text-based selector (invalid CSS)...\n');
    const textSelectorResult = await browser.click("button[name='provider'][text='Continue with Google']");
    console.log('Text selector result:', textSelectorResult);
    
    if (!textSelectorResult.success) {
      // Test 4: Try clickByText fallback
      console.log('\n🖱️  Test 4: Using clickByText fallback...\n');
      const clickByTextResult = await browser.clickByText('Continue with Google');
      console.log('ClickByText result:', clickByTextResult);
    }
    
    await browser.page.waitForTimeout(3000);
    
    console.log('\n' + '='.repeat(80));
    console.log('\n✅ Tests complete! Check the browser window.\n');
    
    await browser.page.waitForTimeout(5000);
    await browser.close();
    
  } catch (error) {
    console.error('\n❌ Test error:', error.message);
    try {
      await browser.close();
    } catch (e) {}
    process.exit(1);
  }
}

testClickImprovements();
