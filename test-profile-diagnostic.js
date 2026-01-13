import { chromium } from 'playwright';
import { existsSync, readdirSync } from 'fs';
import { join } from 'path';

async function diagnosticTest() {
  console.log('\n🔍 Chrome Profile Diagnostic Test\n');
  console.log('=' .repeat(60));
  
  const profilePath = '/home/brilworks/.config/google-chrome/Profile 3';
  const parentPath = '/home/brilworks/.config/google-chrome';
  
  // 1. Check if paths exist
  console.log('\n1️⃣  Checking paths...');
  console.log(`   Parent Path: ${parentPath}`);
  console.log(`   - Exists: ${existsSync(parentPath) ? '✅' : '❌'}`);
  
  console.log(`\n   Profile Path: ${profilePath}`);
  console.log(`   - Exists: ${existsSync(profilePath) ? '✅' : '❌'}`);
  
  // 2. List available profiles
  if (existsSync(parentPath)) {
    console.log('\n2️⃣  Available Chrome profiles:');
    const items = readdirSync(parentPath).filter(item => 
      item.startsWith('Profile') || item === 'Default' || item === 'Guest Profile'
    );
    
    if (items.length === 0) {
      console.log('   ❌ No profiles found!');
    } else {
      items.forEach((item, i) => {
        const fullPath = join(parentPath, item);
        const hasPreferences = existsSync(join(fullPath, 'Preferences'));
        console.log(`   ${i + 1}. ${item} ${hasPreferences ? '✅ (has data)' : '❓'}`);
      });
    }
  }
  
  // 3. Check profile contents
  if (existsSync(profilePath)) {
    console.log(`\n3️⃣  Profile directory contents:`);
    const files = readdirSync(profilePath).slice(0, 10);
    files.forEach(file => console.log(`   - ${file}`));
    
    const hasHistory = existsSync(join(profilePath, 'History'));
    const hasBookmarks = existsSync(join(profilePath, 'Bookmarks'));
    const hasPreferences = existsSync(join(profilePath, 'Preferences'));
    
    console.log(`\n   Profile Data:`);
    console.log(`   - History: ${hasHistory ? '✅' : '❌'}`);
    console.log(`   - Bookmarks: ${hasBookmarks ? '✅' : '❌'}`);
    console.log(`   - Preferences: ${hasPreferences ? '✅' : '❌'}`);
  }
  
  // 4. Try loading with parent directory (user-data-dir)
  console.log('\n4️⃣  Testing with parent directory (--user-data-dir)...');
  
  try {
    console.log('   ⏳ Launching with parent path...');
    const context = await chromium.launchPersistentContext(parentPath, {
      headless: false,
      channel: 'chrome',
      args: ['--no-sandbox'],
    });
    
    const browser = context.browser();
    console.log('   ✅ Launch successful with parent path!');
    
    // Check if page loads
    const page = context.pages()[0] || await context.newPage();
    await page.goto('https://www.google.com');
    console.log('   ✅ Navigation successful');
    
    await context.close();
    console.log('\n✅ SOLUTION: Use parent directory path instead!');
    console.log(`   Profile Path: ${parentPath}`);
    console.log('   This will let Chrome choose the correct profile (likely "Default")');
    
  } catch (error) {
    console.log(`   ❌ Failed: ${error.message}`);
  }
  
  // 5. Try with specific profile
  console.log('\n5️⃣  Testing with specific profile path...');
  
  try {
    if (existsSync(profilePath)) {
      console.log('   ⏳ Launching with specific profile path...');
      const context = await chromium.launchPersistentContext(profilePath, {
        headless: false,
        channel: 'chrome',
        args: ['--no-sandbox'],
      });
      
      const browser = context.browser();
      console.log('   ✅ Launch successful!');
      
      // Try to detect if it's a new profile or existing
      const page = context.pages()[0] || await context.newPage();
      const hasContent = await page.evaluate(() => document.body.children.length > 0);
      
      console.log(`   Page content: ${hasContent ? '✅ Yes (profile loaded)' : '❌ No (blank)'}`);
      
      await context.close();
    } else {
      console.log(`   ❌ Profile path does not exist: ${profilePath}`);
    }
  } catch (error) {
    console.log(`   ❌ Failed: ${error.message}`);
  }
  
  console.log('\n' + '='.repeat(60));
  console.log('\n📋 Recommendation:');
  console.log('   If your profile is not loading, try using the parent path:');
  console.log(`   userDataDir: '${parentPath}'`);
  console.log('\n');
}

diagnosticTest().catch(console.error);
