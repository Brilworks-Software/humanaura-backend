import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

async function checkAllProfileEmails() {
  console.log('\n📧 Chrome Profile Email Checker\n');
  console.log('='.repeat(70));
  
  const chromePath = '/home/brilworks/.config/google-chrome';
  
  // Get all available profiles
  const profiles = readdirSync(chromePath).filter(item => 
    item.startsWith('Profile') || item === 'Default' || item === 'Guest Profile'
  ).sort();
  
  console.log(`\n🔍 Found ${profiles.length} profiles\n`);
  
  const profileEmails = [];
  
  for (const profile of profiles) {
    const profilePath = join(chromePath, profile);
    const preferencesPath = join(profilePath, 'Preferences');
    
    try {
      const preferencesData = readFileSync(preferencesPath, 'utf8');
      const preferences = JSON.parse(preferencesData);
      
      // Extract email information
      let email = 'No email found';
      let accountInfo = null;
      
      // Check for account info
      if (preferences.account && preferences.account.email) {
        email = preferences.account.email;
        accountInfo = preferences.account;
      }
      
      // Check for chromeos user info
      if (preferences.gaia && preferences.gaia.email) {
        email = preferences.gaia.email;
      }
      
      // Check signin.allowed_patterns or other account indicators
      if (preferences.account_manager && preferences.account_manager.accounts) {
        const accounts = Object.values(preferences.account_manager.accounts);
        if (accounts.length > 0) {
          email = accounts[0].email || email;
        }
      }
      
      // Check for sync enabled and account email
      if (preferences.sync && preferences.sync.requested_types) {
        // Sync is configured - profile is likely active
        if (preferences.account) {
          email = preferences.account.email || email;
        }
      }
      
      profileEmails.push({
        profile,
        path: profilePath,
        email,
        accountInfo
      });
      
      console.log(`📁 ${profile}`);
      console.log(`   📧 Email: ${email}`);
      console.log(`   📂 Path: ${profilePath}`);
      console.log(`   📍 Preferences found: ✅\n`);
      
    } catch (error) {
      console.log(`📁 ${profile}`);
      console.log(`   ⚠️  Could not read preferences: ${error.message}`);
      console.log(`   📂 Path: ${profilePath}\n`);
      
      profileEmails.push({
        profile,
        path: profilePath,
        email: 'Error reading preferences',
        error: error.message
      });
    }
  }
  
  // Summary
  console.log('='.repeat(70));
  console.log('\n📊 PROFILE EMAIL SUMMARY\n');
  
  profileEmails.forEach((item, i) => {
    console.log(`${i + 1}. ${item.profile}`);
    console.log(`   Email: ${item.email}`);
  });
  
  console.log('\n' + '='.repeat(70));
  console.log('\n💡 Note: Some profiles may not show emails if:');
  console.log('   - User is not signed into Chrome');
  console.log('   - Account info is encrypted');
  console.log('   - Guest profile (no account)\n');
}

checkAllProfileEmails().catch(console.error);
