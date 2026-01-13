import { readFileSync, existsSync } from 'fs';
import { join } from 'path';

function checkChromeSignInAccounts() {
  console.log('\n🔐 Chrome Sign-In Accounts Detector\n');
  console.log('='.repeat(80));
  
  const chromePath = '/home/brilworks/.config/google-chrome';
  const localStatePath = join(chromePath, 'Local State');
  
  console.log(`\n📂 Checking Chrome Local State: ${localStatePath}\n`);
  
  if (!existsSync(localStatePath)) {
    console.log('❌ Local State file not found\n');
    return;
  }
  
  try {
    const localStateData = readFileSync(localStatePath, 'utf8');
    const localState = JSON.parse(localStateData);
    
    // Check for profile info at the root level
    console.log('📊 Checking for signed-in accounts...\n');
    
    const accounts = [];
    
    // Check account_manager section
    if (localState.account_manager && localState.account_manager.accounts) {
      console.log('✅ Found accounts in account_manager:\n');
      Object.entries(localState.account_manager.accounts).forEach(([key, account]) => {
        console.log(`   Account ID: ${key}`);
        if (account.email) {
          console.log(`   📧 Email: ${account.email}`);
          accounts.push(account.email);
        }
        if (account.gaia_id) console.log(`   GAIA ID: ${account.gaia_id}`);
        console.log('');
      });
    }
    
    // Check profile list
    if (localState.profile && localState.profile.info_cache) {
      console.log('\n✅ Found profiles with info:\n');
      Object.entries(localState.profile.info_cache).forEach(([profileName, profileInfo]) => {
        console.log(`   Profile: ${profileName}`);
        if (profileInfo.name) console.log(`   Name: ${profileInfo.name}`);
        if (profileInfo.user_name) console.log(`   User: ${profileInfo.user_name}`);
        if (profileInfo.gaia_id) console.log(`   GAIA ID: ${profileInfo.gaia_id}`);
        console.log('');
      });
    }
    
    // Check signin info
    if (localState.signin && localState.signin.allowed_patterns) {
      console.log('\n✅ Sign-in configuration found');
    }
    
    // Direct email search in Local State
    console.log('\n🔍 Searching for email patterns in Local State...\n');
    const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const foundEmails = localStateData.match(emailRegex) || [];
    const uniqueEmails = [...new Set(foundEmails)];
    
    if (uniqueEmails.length > 0) {
      console.log(`Found ${uniqueEmails.length} email(s):\n`);
      uniqueEmails.forEach(email => {
        console.log(`   📧 ${email}`);
      });
    } else {
      console.log('ℹ️  No email patterns found in Local State');
    }
    
    // Check gaia_cookies
    if (localState.gaia_cookies) {
      console.log('\n✅ GAIA cookies found - account sync is active');
    }
    
    // Summary
    console.log('\n' + '='.repeat(80));
    console.log('\n📋 SUMMARY:\n');
    
    if (uniqueEmails.length > 0) {
      console.log(`✅ Found ${uniqueEmails.length} potential account email(s):`);
      uniqueEmails.forEach((email, i) => {
        console.log(`   ${i + 1}. ${email}`);
      });
    } else {
      console.log('⚠️  No emails found in Chrome Local State');
      console.log('\nPossible reasons:');
      console.log('  • Not signed into any Chrome account');
      console.log('  • Email data is encrypted');
      console.log('  • Chrome sync is not enabled');
    }
    
    console.log('\n' + '='.repeat(80) + '\n');
    
  } catch (error) {
    console.error(`❌ Error reading Local State: ${error.message}\n`);
  }
}

checkChromeSignInAccounts();
