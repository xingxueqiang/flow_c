import { NativeConnection, Worker } from '@temporalio/worker';
import { WorkflowClient } from '@temporalio/client';
import { defineWorkflow, defineActivity, sleep } from '@temporalio/workflow';
import * as wf from '@temporalio/workflow';

export async function data_prep(input) {
  console.log('Processing data from: default');
  await new Promise(resolve => setTimeout(resolve, 2000));
  return { status: 'completed', recordsProcessed: 1000 };
}


export async function model_train(input) {
  console.log('Training model: 模型训练');
  console.log('GPU Enabled: Yes');
  await new Promise(resolve => setTimeout(resolve, 5000));
  return { status: 'completed', modelName: '模型训练' };
}


export async function human_approval(input) {
  console.log('Creating human task: 人工审批');
  console.log('Assignee: admin');
  const task = {
    id: 'task-' + Date.now(),
    name: '人工审批',
    assignee: 'admin',
    status: 'pending',
    createdAt: new Date().toISOString()
  };
  console.log('Human task created, waiting for approval...');
  return task;
}


export async function rule_group_1(input) {
  console.log('Executing RuleGroup: 边缘规则组');
  await new Promise(resolve => setTimeout(resolve, 1000));
  return { status: 'completed' };
}


export async function rtsp_input(input) {
  console.log('Executing MQTT: RTSP视频源');
  await new Promise(resolve => setTimeout(resolve, 1000));
  return { status: 'completed' };
}


export async function inference(input) {
  console.log('Training model: AI推理');
  console.log('GPU Enabled: No');
  await new Promise(resolve => setTimeout(resolve, 5000));
  return { status: 'completed', modelName: 'AI推理' };
}


export async function mqtt_alert(input) {
  console.log('Executing Alert: MQTT告警');
  await new Promise(resolve => setTimeout(resolve, 1000));
  return { status: 'completed' };
}

const workflow = defineWorkflow(async () => {
  console.log('Workflow started at:', new Date().toISOString());

  const signalResults = {};
  const signalDefinitions = {};

  signalDefinitions['approval_human-approval'] = wf.defineSignal('approval_human-approval');

  const data_prepResult = await wf.executeActivity(
    data_prep,
    {},
    { 
      scheduleToCloseTimeout: '30 minutes',
      retry: { maximumAttempts: 3 }
    }
  );
  console.log('数据准备 completed:', data_prepResult);

  const model_trainResult = await wf.executeActivity(
    model_train,
    {},
    { 
      scheduleToCloseTimeout: '30 minutes',
      retry: { maximumAttempts: 3 }
    }
  );
  console.log('模型训练 completed:', model_trainResult);

  console.log('Waiting for human approval: 人工审批');
  const human-approvalApproval = await Promise.race([
    wf.waitForSignal(signalDefinitions['approval_human-approval']),
    (async () => {
      await wf.sleep('86400 seconds');
      return { status: 'timeout', reason: 'Approval timeout' };
    })()
  ]);
  console.log('Approval result:', human-approvalApproval);

  if (human-approvalApproval.status === 'approved') {
  } else {
    throw new Error('Approval rejected or timed out');
  }

  console.log('Workflow completed at:', new Date().toISOString());
  return { status: 'completed' };
});

export async function executeWorkflow(input) {
  const client = new WorkflowClient({
    connection: await NativeConnection.connect({ address: 'localhost:7233' })
  });
  const handle = await client.start(workflow, {
    taskQueue: 'flow-c-queue',
    workflowId: 'flow-c-workflow-' + Date.now(),
    args: [input]
  });
  console.log('Workflow started with ID:', handle.workflowId);
  return await handle.result();
}

export async function startWorker() {
  const connection = await NativeConnection.connect({ 
    address: process.env.TEMPORAL_ADDRESS || 'localhost:7233'
  });
  const worker = await Worker.create({
    connection,
    taskQueue: 'flow-c-queue',
    workflows: [workflow],
    activities: { data_prep, model_train, human_approval, rule_group_1, rtsp_input, inference, mqtt_alert },
    maxConcurrentTaskExecutionSize: 10
  });
  console.log('Worker started on task queue: flow-c-queue');
  await worker.run();
}

if (require.main === module) {
  startWorker().catch(err => {
    console.error('Worker failed:', err);
    process.exit(1);
  });
}
