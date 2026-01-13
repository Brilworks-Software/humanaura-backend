import { readdirSync, readFileSync, existsSync } from 'fs';
import { join } from 'path';

async function inspectAllProfiles() {
  console.log('\n🔍 Chrome Profile Inspector\n');
  console.log('='.repeat(80));
  
  const chromePath = '/home/brilworks/.config/google-chrome';
  
  // Get all available profiles
  const profiles = readdirSync(chromePath).filter(item => 
    item.startsWith('Profile') || item === 'Default' || item === 'Guest Profile'
  ).sort();
  
  console.log(`\nFound ${profiles.length} Chrome Profiles:\n`);
  
  for (const profile of profiles) {
    const profilePath = join(chromePath, profile);
    const preferencesPath = join(profilePath, 'Preferences');
    
    console.log('─'.repeat(80));
    console.log(`\n📁 Profile: ${profile}`);
    console.log(`📂 Path: ${profilePath}\n`);
    
    try {
      if (!existsSync(preferencesPath)) {
        console.log('   ⚠️  No Preferences file found');
        continue;
      }
      
      const preferencesData = readFileSync(preferencesPath, 'utf8');
      const prefs = JSON.parse(preferencesData);
      
      // Profile info
      if (prefs.profile) {
        console.log('📌 Profile Information:');
        if (prefs.profile.name) console.log(`   Name: ${prefs.profile.name}`);
        if (prefs.profile.avatar_index) console.log(`   Avatar Index: ${prefs.profile.avatar_index}`);
      }
      
      // Sync status
      if (prefs.sync) {
        console.log('\n🔄 Sync Status:');
        if (prefs.sync.requested_types) {
          const syncTypes = Object.entries(prefs.sync.requested_types)
            .filter(([_, v]) => v)
            .map(([k, _]) => k);
          if (syncTypes.length > 0) {
            console.log(`   ✅ Syncing: ${syncTypes.join(', ')}`);
          }
        }
      }
      
      // Browser data
      console.log('\n📊 Browser Data:');
      
      const historyPath = join(profilePath, 'History');
      const bookmarksPath = join(profilePath, 'Bookmarks');
      const faviconsPath = join(profilePath, 'Favicons');
      const cookiesPath = join(profilePath, 'Cookies');
      
      console.log(`   History: ${existsSync(historyPath) ? '✅' : '❌'}`);
      console.log(`   Bookmarks: ${existsSync(bookmarksPath) ? '✅' : '❌'}`);
      console.log(`   Favicons: ${existsSync(faviconsPath) ? '✅' : '❌'}`);
      console.log(`   Cookies: ${existsSync(cookiesPath) ? '✅' : '❌'}`);
      
      // Extensions
      if (prefs.extensions && prefs.extensions.settings) {
        const extensionCount = Object.keys(prefs.extensions.settings).length;
        console.log(`\n🧩 Extensions: ${extensionCount} installed`);
        
        const topExtensions = Object.entries(prefs.extensions.settings)
          .filter(([_, ext]) => ext.state === 1) // 1 = enabled
          .slice(0, 5)
          .map(([_, ext]) => ext.name);
        
        if (topExtensions.length > 0) {
          topExtensions.forEach(name => {
            if (name) console.log(`   • ${name}`);
          });
        }
      }
      
      // Last active time
      if (prefs.profile && prefs.profile.last_active_time) {
        const timestamp = parseInt(prefs.profile.last_active_time);
        const date = new Date(timestamp * 1000);
        console.log(`\n⏰ Last Active: ${date.toLocaleString()}`);
      }
      
      console.log('\n');
      
    } catch (error) {
      console.log(`   ❌ Error reading profile: ${error.message}\n`);
    }
  }
  
  console.log('='.repeat(80));
  console.log('\n✨ Profile inspection complete!\n');
}

inspectAllProfiles().catch(console.error);
