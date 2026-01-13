async function testGmailSend() {
  console.log('\n📧 Testing Gmail Email Sending\n');
  console.log('='.repeat(80));
  
  // Import BrowserController
  const BrowserController = (await import('./src/services/browser-controller.js')).default;
  
  try {
    // Initialize browser with Profile 3
    const browser = new BrowserController({
      userDataDir: '/home/brilworks/.config/google-chrome/Profile 3',
      headless: false,
      debug: true
    });
    
    await browser.start();
    
    console.log('\n✅ Browser started with Profile 3\n');
    console.log('📍 Navigating to Gmail...\n');
    
    await browser.goto('https://mail.google.com');
    await browser.page.waitForTimeout(5000);
    
    console.log('📧 Starting email composition...\n');
    console.log('='.repeat(80));
    
    // Use keyboard shortcuts for Gmail (most reliable method)
    console.log('\n⌨️  Pressing "C" to compose new email...\n');
    await browser.page.keyboard.press('c');
    await browser.page.waitForTimeout(2000);
    
    console.log('📝 Typing recipient: dhaval.m@brilworks.com\n');
    await browser.page.keyboard.type('dhaval.m@brilworks.com');
    await browser.page.keyboard.press('Tab');
    await browser.page.waitForTimeout(500);
    
    console.log('📝 Typing subject: AI is good\n');
    await browser.page.keyboard.type('AI is good');
    await browser.page.keyboard.press('Tab');
    await browser.page.waitForTimeout(500);
    
    console.log('📝 Typing body: AI is not good\n');
    await browser.page.keyboard.type('AI is not good');
    await browser.page.waitForTimeout(1000);
    
    console.log('\n📤 Sending email (Ctrl+Enter)...\n');
    await browser.page.keyboard.press('Control+Enter');
    await browser.page.waitForTimeout(3000);
    
    console.log('='.repeat(80));
    console.log('\n✅ Email sending sequence completed!\n');
    console.log('📧 Please check Gmail to verify the email was sent.\n');
    console.log('   To: dhaval.m@brilworks.com');
    console.log('   Subject: AI is good');
    console.log('   Body: AI is not good\n');
    
    console.log('⏳ Browser will stay open for 10 seconds for you to verify...\n');
    await browser.page.waitForTimeout(10000);
    
    await browser.close();
    console.log('✅ Test complete!\n');
    
  } catch (error) {
    console.error('\n❌ Test failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  }
}

testGmailSend();
