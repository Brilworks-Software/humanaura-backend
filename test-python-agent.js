/**
 * Test the Python Agent Orchestrator
 * Run with: node test-python-agent.js
 */
import PythonAgentOrchestrator from './src/services/python-agent-orchestrator.js';

async function testPythonAgent() {
  console.log('🧪 Testing Python Agent Orchestrator...\n');

  const orchestrator = new PythonAgentOrchestrator({ debug: true });

  // Listen to agent updates
  orchestrator.on('agent_update', (update) => {
    console.log(`📡 Update [${update.type}]:`, update.data);
  });

  orchestrator.on('task_started', (data) => {
    console.log('🚀 Task started:', data.goal);
  });

  orchestrator.on('task_completed', (data) => {
    console.log('✅ Task completed!');
  });

  orchestrator.on('task_error', (data) => {
    console.error('❌ Task error:', data.error);
  });

  try {
    // Test 1: Simple navigation
    console.log('Test 1: Navigate to Google');
    console.log('='.repeat(60));
    
    const result = await orchestrator.startTask({
      userId: 'test_user',
      goal: 'Go to google.com',
      options: {
        headless: false
      }
    });

    console.log('\nFinal Result:', JSON.stringify(result, null, 2));

  } catch (error) {
    console.error('❌ Test failed:', error.message);
    process.exit(1);
  }
}

testPythonAgent();
