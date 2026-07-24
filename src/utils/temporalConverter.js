export const canvasToTemporalWorkflow = (nodes, edges, workflowName = 'MyWorkflow') => {
  const startNode = nodes.find((n) => n.data.nodeType === 'start')
  const endNode = nodes.find((n) => n.data.nodeType === 'end')
  
  const taskNodes = nodes.filter((n) => 
    n.data.nodeType !== 'start' && n.data.nodeType !== 'end'
  )
  
  const edgeMap = new Map()
  edges.forEach((edge) => {
    if (!edgeMap.has(edge.source)) {
      edgeMap.set(edge.source, [])
    }
    edgeMap.get(edge.source).push(edge.target)
  })

  const taskDefinitions = []
  const activityNames = []
  
  taskNodes.forEach((node) => {
    const activityName = node.id.replace(/[^a-z0-9-]/gi, '_').replace(/-/g, '_')
    activityNames.push(activityName)
    
    let activityBody = ''
    if (node.data.nodeType === 'task') {
      const command = node.data.command || 'echo "Task executed"'
      activityBody = `      console.log('Executing task: ${node.data.label}');\n      await new Promise(resolve => setTimeout(resolve, 1000));\n      return 'Task completed: ${node.data.label}';`
    } else if (node.data.nodeType === 'model') {
      activityBody = `      console.log('Training model: ${node.data.label}');\n      // GPU resources: ${node.data.useGPU ? 'Enabled' : 'Disabled'}\n      await new Promise(resolve => setTimeout(resolve, 5000));\n      return 'Model training completed';`
    } else if (node.data.nodeType === 'data') {
      activityBody = `      console.log('Processing data from: ${node.data.dataSource || 'default'}');\n      await new Promise(resolve => setTimeout(resolve, 2000));\n      return 'Data processing completed';`
    } else if (node.data.nodeType === 'condition') {
      activityBody = `      console.log('Checking condition: ${node.data.condition || 'true'}');\n      const result = ${node.data.condition || 'true'};\n      return result;`
    }
    
    taskDefinitions.push(`
export async function ${activityName}(input) {${activityBody}
}
    `.trim())
  })

  const getNextTasks = (nodeId) => {
    return edgeMap.get(nodeId) || []
  }

  const buildWorkflowLogic = () => {
    const logicParts = []
    const visited = new Set()
    
    const buildStep = (nodeId, indent = 2) => {
      if (visited.has(nodeId)) return ''
      if (nodeId === endNode?.id) return ''
      
      visited.add(nodeId)
      const node = nodes.find((n) => n.id === nodeId)
      if (!node || node.data.nodeType === 'start') {
        const nextNodes = getNextTasks(nodeId)
        return nextNodes.map((nextId) => buildStep(nextId, indent)).join('\n')
      }
      
      const activityName = node.id.replace(/[^a-z0-9-]/gi, '_').replace(/-/g, '_')
      const nextNodes = getNextTasks(nodeId)
      
      let stepCode = `    const ${activityName}Result = await workflow.executeActivity(\n      ${activityName},\n      {},\n      { scheduleToCloseTimeout: '30 minutes' }\n    );\n    console.log('${node.data.label} result:', ${activityName}Result);`
      
      if (nextNodes.length > 0) {
        if (nextNodes.length === 1) {
          stepCode += '\n' + buildStep(nextNodes[0], indent)
        } else {
          stepCode += '\n    // Parallel execution for multiple branches\n    const parallelResults = await Promise.all([\n'
          nextNodes.forEach((nextId) => {
            const nextNode = nodes.find((n) => n.id === nextId)
            if (nextNode) {
              const nextActivityName = nextId.replace(/[^a-z0-9-]/gi, '_').replace(/-/g, '_')
              stepCode += `      workflow.executeActivity(${nextActivityName}, {}, { scheduleToCloseTimeout: '30 minutes' }),\n`
            }
          })
          stepCode += '    ]);\n    console.log(\'Parallel results:\', parallelResults);'
        }
      }
      
      return stepCode
    }
    
    return buildStep(startNode?.id || taskNodes[0]?.id)
  }

  const workflowCode = `import { NativeConnection, Worker } from '@temporalio/worker';
import { WorkflowClient } from '@temporalio/client';
import { defineWorkflow, defineActivity } from '@temporalio/workflow';

${taskDefinitions.join('\n\n')}

const ${workflowName} = defineWorkflow(async () => {
${buildWorkflowLogic()}
  return 'Workflow completed successfully';
});

export async function startWorker() {
  const connection = await NativeConnection.connect({ address: 'localhost:7233' });
  
  const worker = await Worker.create({
    connection,
    taskQueue: '${workflowName.toLowerCase()}-queue',
    workflows: [${workflowName}],
    activities: { ${activityNames.join(', ')} }
  });
  
  await worker.run();
}

export async function executeWorkflow() {
  const client = new WorkflowClient({ connection: await NativeConnection.connect({ address: 'localhost:7233' }) });
  
  const handle = await client.start(${workflowName}, {
    taskQueue: '${workflowName.toLowerCase()}-queue',
    workflowId: '${workflowName}-' + Date.now()
  });
  
  console.log('Workflow started with ID:', handle.workflowId);
  const result = await handle.result();
  console.log('Workflow result:', result);
  return result;
}

if (require.main === module) {
  startWorker().catch(err => {
    console.error('Worker failed:', err);
    process.exit(1);
  });
}
`

  return workflowCode
}
