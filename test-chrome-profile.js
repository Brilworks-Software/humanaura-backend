import BrowserController from './src/services/browser-controller.js';
import { readdirSync, existsSync } from 'fs';
import { join } from 'path';

async function testAllChromeProfiles() {
  console.log('\n🧪 Testing All Chrome Profiles\n');
  console.log('='.repeat(70));
  
  const chromePath = '/home/brilworks/.config/google-chrome';
  
  // Get all available profiles
  const profiles = readdirSync(chromePath).filter(item => 
    item.startsWith('Profile') || item === 'Default' || item === 'Guest Profile'
  ).sort();
  
  console.log(`\n📁 Found ${profiles.length} profiles:\n`);
  profiles.forEach((profile, i) => {
    console.log(`  ${i + 1}. ${profile}`);
  });
  
  console.log('\n' + '='.repeat(70));
  console.log('\n🔄 Testing each profile...\n');
  
  const results = [];
  
  for (const profile of profiles) {
    const profilePath = join(chromePath, profile);
    console.log(`\n${'─'.repeat(70)}`);
    console.log(`🧪 Testing: ${profile}`);
    console.log(`📂 Path: ${profilePath}`);
    console.log('─'.repeat(70));
    
    const browser = new BrowserController({
      userDataDir: profilePath,
      headless: false,
      debug: false // Reduce noise
    });
    
    try {
      console.log('⏳ Loading profile...');
      await browser.start();
      
      console.log('✅ Profile loaded successfully');
      console.log('🌐 Testing navigation...');
      
      const result = await browser.goto('https://google.com');
      console.log(`✅ Navigation successful: ${result.title}`);
      
      // Keep it open briefly
      await new Promise(resolve => setTimeout(resolve, 3000));
      
      await browser.close();
      
      results.push({
        profile,
        status: '✅ WORKING',
        path: profilePath
      });
      
      console.log(`✅ ${profile} - SUCCESS`);
      
    } catch (error) {
      console.error(`❌ ${profile} - FAILED: ${error.message.substring(0, 80)}`);
      
      results.push({
        profile,
        status: '❌ FAILED',
        error: error.message.substring(0, 100),
        path: profilePath
      });
    }
  }
  
  // Summary
  console.log('\n\n' + '='.repeat(70));
  console.log('📊 TEST SUMMARY');
  console.log('='.repeat(70) + '\n');
  
  results.forEach((result, i) => {
    console.log(`${i + 1}. ${result.status} - ${result.profile}`);
    if (result.error) {
      console.log(`   └─ Error: ${result.error}`);
    }
  });
  
  const working = results.filter(r => r.status.includes('✅')).length;
  const total = results.length;
  
  console.log(`\n✨ Result: ${working}/${total} profiles working\n`);
  console.log('='.repeat(70) + '\n');
}

testAllChromeProfiles().catch(console.error);
