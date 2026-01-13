// Example: Record Instagram DM workflow and replay with different names
// This demonstrates the parameterized recording feature

import RecorderService from './src/services/recorder-service.js';

async function demonstrateParameterizedRecording() {
  const recorder = new RecorderService({ debug: true });
  
  console.log('═══════════════════════════════════════════════════════════');
  console.log('🎯 PARAMETERIZED RECORDING DEMO');
  console.log('═══════════════════════════════════════════════════════════');
  console.log('');
  console.log('This demo shows how to:');
  console.log('1. Record a workflow ONCE (e.g., search for "Virat Kohli" on Instagram)');
  console.log('2. Replay it with DIFFERENT names (e.g., "Rohit Sharma", "MS Dhoni")');
  console.log('');
  console.log('The AI will automatically detect which values should be parameters!');
  console.log('');
  console.log('═══════════════════════════════════════════════════════════\n');
  
  // Step 1: Record the workflow
  console.log('📝 STEP 1: RECORD THE WORKFLOW');
  console.log('─────────────────────────────────────────────────────────\n');
  console.log('A browser will open. Please perform these actions:');
  console.log('  1. Go to Instagram (or any site)');
  console.log('  2. Search for a celebrity name (e.g., "Virat Kohli")');
  console.log('  3. Click on their profile');
  console.log('  4. Click the Message button');
  console.log('  5. Type a message (e.g., "Hello")');
  console.log('  6. (DON\'T actually send - just type the message)');
  console.log('');
  console.log('When done, press ENTER in this terminal to stop recording...\n');
  
  try {
    await recorder.startRecording('instagram-dm-demo', 'https://www.instagram.com');
    
    // Wait for user to complete actions
    await new Promise(resolve => {
      process.stdin.once('data', resolve);
    });
    
    console.log('\n⏹️  Stopping recording and analyzing with AI...\n');
    const result = await recorder.stopRecording();
    
    console.log('\n✅ Recording saved:', result.recording.fileName);
    console.log('');
    
    // Step 2: Explain what happened
    console.log('═══════════════════════════════════════════════════════════');
    console.log('🤖 AI ANALYSIS COMPLETE');
    console.log('═══════════════════════════════════════════════════════════\n');
    console.log('The AI has analyzed your recording and identified which');
    console.log('values can be parameterized. Check the generated file to');
    console.log('see the parameters!\n');
    
    // Step 3: Demonstrate replay with different parameters
    console.log('═══════════════════════════════════════════════════════════');
    console.log('▶️  STEP 2: REPLAY WITH DIFFERENT NAMES');
    console.log('═══════════════════════════════════════════════════════════\n');
    console.log('Now let\'s replay the SAME workflow with different names:\n');
    
    const exampleParams = [
      { SEARCH_NAME: 'Rohit Sharma', MESSAGE_TEXT: 'Hi there!' },
      { SEARCH_NAME: 'MS Dhoni', MESSAGE_TEXT: 'Hello Captain!' }
    ];
    
    console.log('Example 1: Replay with "Rohit Sharma"');
    console.log('─────────────────────────────────────────────────────────');
    console.log(`node recordings/${result.recording.fileName} --params '${JSON.stringify(exampleParams[0])}'`);
    console.log('');
    
    console.log('Example 2: Replay with "MS Dhoni"');
    console.log('─────────────────────────────────────────────────────────');
    console.log(`node recordings/${result.recording.fileName} --params '${JSON.stringify(exampleParams[1])}'`);
    console.log('');
    
    console.log('Or use the API:');
    console.log('─────────────────────────────────────────────────────────');
    console.log(`curl -X POST http://localhost:3001/api/recorder/replay \\`);
    console.log(`  -H "Content-Type: application/json" \\`);
    console.log(`  -d '{"fileName": "${result.recording.fileName}", "params": ${JSON.stringify(exampleParams[0])}}'`);
    console.log('');
    
    // Step 4: Demonstrate one replay
    console.log('═══════════════════════════════════════════════════════════');
    console.log('🚀 AUTO-REPLAYING WITH CUSTOM PARAMETERS');
    console.log('═══════════════════════════════════════════════════════════\n');
    console.log('Press ENTER to replay with "Rohit Sharma"...\n');
    
    await new Promise(resolve => {
      process.stdin.once('data', resolve);
    });
    
    console.log('\n▶️  Replaying with custom parameters...\n');
    await recorder.replayRecording(result.recording.fileName, exampleParams[0]);
    
    console.log('\n═══════════════════════════════════════════════════════════');
    console.log('✅ DEMO COMPLETE!');
    console.log('═══════════════════════════════════════════════════════════\n');
    console.log('Key Features:');
    console.log('  ✓ Record once, replay with different data');
    console.log('  ✓ AI automatically detects parameters');
    console.log('  ✓ No manual editing required');
    console.log('  ✓ Works with any website/workflow');
    console.log('');
    console.log('Check recordings/ folder for the generated script!');
    console.log('');
    
    process.exit(0);
    
  } catch (error) {
    console.error('\n❌ Demo failed:', error.message);
    process.exit(1);
  }
}

// Frontend integration example
function frontendExample() {
  console.log('\n═══════════════════════════════════════════════════════════');
  console.log('💻 FRONTEND INTEGRATION EXAMPLE');
  console.log('═══════════════════════════════════════════════════════════\n');
  console.log(`
// 1. Start recording
const startRecording = async () => {
  const response = await fetch('http://localhost:3001/api/recorder/start', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'instagram-dm',
      startUrl: 'https://www.instagram.com'
    })
  });
  
  const result = await response.json();
  console.log('Recording started:', result.recording.fileName);
};

// 2. Stop recording (AI will analyze and extract parameters)
const stopRecording = async () => {
  const response = await fetch('http://localhost:3001/api/recorder/stop', {
    method: 'POST'
  });
  
  const result = await response.json();
  console.log('Recording saved with AI-detected parameters!');
  return result.recording.fileName;
};

// 3. Replay with different parameters
const replayWithParams = async (fileName, params) => {
  const response = await fetch('http://localhost:3001/api/recorder/replay', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fileName: fileName,
      params: {
        SEARCH_NAME: 'Rohit Sharma',
        MESSAGE_TEXT: 'Hello from automated system!'
      }
    })
  });
  
  const result = await response.json();
  console.log('Replay started with custom parameters!');
};

// 4. Batch replay for multiple users
const batchReplay = async (fileName, users) => {
  for (const user of users) {
    await fetch('http://localhost:3001/api/recorder/replay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: fileName,
        params: { SEARCH_NAME: user.name, MESSAGE_TEXT: user.message }
      })
    });
    
    // Wait between replays
    await new Promise(r => setTimeout(r, 5000));
  }
};
`);
}

// Run the demo
console.log('\nStarting demo in 3 seconds...\n');
setTimeout(() => {
  demonstrateParameterizedRecording();
}, 3000);
