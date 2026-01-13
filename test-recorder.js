// Example test script for recorder service
// Run with: node test-recorder.js

import RecorderService from './src/services/recorder-service.js';

async function testRecorder() {
  const recorder = new RecorderService({ debug: true });
  
  console.log('🧪 Testing Recorder Service\n');
  
  // Test 1: List recordings (should be empty initially)
  console.log('📋 Test 1: List recordings');
  const recordings = recorder.listRecordings();
  console.log(`Found ${recordings.length} recordings\n`);
  
  // Test 2: Start recording
  console.log('🔴 Test 2: Start recording');
  console.log('   A browser will open. Perform some actions (click, fill, navigate).');
  console.log('   Press Enter in this terminal when done...\n');
  
  try {
    await recorder.startRecording('test-workflow', 'https://www.google.com');
    
    // Wait for user input
    await new Promise(resolve => {
      process.stdin.once('data', resolve);
    });
    
    // Test 3: Stop recording
    console.log('\n⏹️  Test 3: Stop recording');
    const result = await recorder.stopRecording();
    console.log('✅ Recording saved:', result.recording.fileName);
    
    // Test 4: List recordings again
    console.log('\n📋 Test 4: List recordings');
    const updatedRecordings = recorder.listRecordings();
    console.log(`Found ${updatedRecordings.length} recording(s):`);
    updatedRecordings.forEach(rec => {
      console.log(`   - ${rec.name} (${rec.fileName})`);
    });
    
    // Test 5: Replay (optional - uncomment to test)
    // console.log('\n▶️  Test 5: Replay recording');
    // await recorder.replayRecording(result.recording.fileName);
    
    console.log('\n✅ All tests completed!');
    process.exit(0);
    
  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testRecorder();
