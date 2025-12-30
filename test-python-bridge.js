/**
 * Example usage of Python Bridge
 * Run with: node test-python-bridge.js
 */
import PythonBridge from './src/services/python-bridge.js';

async function testPythonBridge() {
  console.log('🧪 Testing Python Bridge...\n');

  const bridge = new PythonBridge({ debug: true });

  try {
    // Test 1: Health Check
    console.log('Test 1: Health Check');
    console.log('='.repeat(50));
    const healthResult = await bridge.execute('_health_check', {});
    console.log('✅ Health check passed!');
    console.log('Result:', JSON.stringify(healthResult, null, 2));
    console.log('\n');

    // Test 2: Advanced Vision (if you have an image)
    // Uncomment and provide an image path to test
    /*
    console.log('Test 2: Advanced Vision Analysis');
    console.log('='.repeat(50));
    const visionResult = await bridge.executeWithFile(
      'advanced_vision',
      '/path/to/your/image.png'
    );
    console.log('✅ Vision analysis completed!');
    console.log('Result:', JSON.stringify(visionResult, null, 2));
    */

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testPythonBridge();
