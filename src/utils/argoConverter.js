import { load, dump } from 'js-yaml'

export const canvasToArgoWorkflow = (nodes, edges, workflowName = 'workflow') => {
  const startNode = nodes.find((n) => n.data.nodeType === 'start')
  const endNode = nodes.find((n) => n.data.nodeType === 'end')
  
  const tasks = []
  const taskMap = new Map()

  nodes.forEach((node) => {
    if (node.data.nodeType !== 'start' && node.data.nodeType !== 'end') {
      const task = {
        name: node.id.replace(/[^a-z0-9-]/gi, '-').toLowerCase(),
        dependencies: [],
      }

      if (node.data.nodeType === 'task') {
        task.template = node.data.taskName || 'task-template'
      } else if (node.data.nodeType === 'model') {
        task.template = node.data.modelName || 'model-training'
      } else if (node.data.nodeType === 'data') {
        task.template = 'data-processing'
      } else if (node.data.nodeType === 'condition') {
        task.template = 'condition-check'
      }

      taskMap.set(node.id, task)
    }
  })

  edges.forEach((edge) => {
    const sourceTask = taskMap.get(edge.source)
    const targetTask = taskMap.get(edge.target)
    
    if (sourceTask && targetTask) {
      targetTask.dependencies.push(sourceTask.name)
    } else if (sourceTask && !targetTask) {
      if (edge.target === endNode?.id) {
        sourceTask.dependencies = []
      }
    } else if (!sourceTask && targetTask) {
      if (edge.source === startNode?.id) {
        targetTask.dependencies = []
      }
    }
  })

  const workflow = {
    apiVersion: 'argoproj.io/v1alpha1',
    kind: 'Workflow',
    metadata: {
      name: workflowName,
    },
    spec: {
      entrypoint: 'main',
      templates: [
        {
          name: 'main',
          dag: {
            tasks: Array.from(taskMap.values()),
          },
        },
      ],
    },
  }

  nodes.forEach((node) => {
    if (node.data.nodeType === 'task') {
      workflow.spec.templates.push({
        name: node.data.taskName || 'task-template',
        container: {
          image: node.data.image || 'alpine:latest',
          command: node.data.command ? node.data.command.split('\n') : ['echo', 'Hello World'],
          env: node.data.envVars
            ? node.data.envVars.split('\n').map((line) => {
                const [key, value] = line.split('=')
                return { name: key?.trim(), value: value?.trim() }
              }).filter((e) => e.name)
            : [],
        },
      })
    } else if (node.data.nodeType === 'model') {
      workflow.spec.templates.push({
        name: node.data.modelName || 'model-training',
        container: {
          image: node.data.image || 'tensorflow/tensorflow:latest',
          command: ['python', '-c', node.data.script || 'print("Training model")'],
          resources: {
            limits: {
              'nvidia.com/gpu': node.data.useGPU ? '1' : '0',
            },
          },
        },
      })
    } else if (node.data.nodeType === 'data') {
      workflow.spec.templates.push({
        name: 'data-processing',
        container: {
          image: node.data.image || 'python:3.9',
          command: ['python', '-c', 'print("Processing data")'],
        },
        inputs: {
          artifacts: [
            {
              name: 'input-data',
              s3: {
                bucket: node.data.dataSource || 'argo-artifacts',
                key: node.data.dataPath || 'data/input',
                endpoint: 'minio:9000',
                insecure: true,
              },
            },
          ],
        },
      })
    } else if (node.data.nodeType === 'condition') {
      workflow.spec.templates.push({
        name: 'condition-check',
        script: {
          image: 'python:3.9',
          command: ['python'],
          source: `
result = ${node.data.condition || 'True'}
print('true' if result else 'false')
          `.trim(),
        },
      })
    }
  })

  return dump(workflow, { indent: 2 })
}

export const argoWorkflowToCanvas = (yamlString) => {
  try {
    const workflow = load(yamlString)
    const nodes = []
    const edges = []

    if (workflow?.spec?.templates) {
      const mainTemplate = workflow.spec.templates.find((t) => t.name === 'main')
      
      if (mainTemplate?.dag?.tasks) {
        let y = 50
        mainTemplate.dag.tasks.forEach((task, index) => {
          const nodeType = task.template?.includes('model') ? 'model' : 
                          task.template?.includes('data') ? 'data' :
                          task.template?.includes('condition') ? 'condition' : 'task'
          
          nodes.push({
            id: `node-${index}`,
            type: 'custom',
            position: { x: 400, y: y },
            data: {
              label: task.name,
              nodeType,
              icon: nodeType === 'model' ? '🤖' : 
                    nodeType === 'data' ? '📊' :
                    nodeType === 'condition' ? '🔀' : '📋',
            },
          })
          y += 130
        })

        nodes.unshift({
          id: 'start-1',
          type: 'custom',
          position: { x: 400, y: 50 },
          data: {
            label: '开始',
            nodeType: 'start',
            icon: '🚀',
          },
        })

        nodes.push({
          id: 'end-1',
          type: 'custom',
          position: { x: 400, y: y },
          data: {
            label: '结束',
            nodeType: 'end',
            icon: '🏁',
          },
        })

        mainTemplate.dag.tasks.forEach((task, index) => {
          const nodeId = `node-${index}`
          
          if (task.dependencies?.length > 0) {
            task.dependencies.forEach((dep) => {
              const sourceIndex = mainTemplate.dag.tasks.findIndex((t) => t.name === dep)
              edges.push({
                id: `e-${dep}-${nodeId}`,
                source: sourceIndex >= 0 ? `node-${sourceIndex}` : 'start-1',
                target: nodeId,
                type: 'smoothstep',
              })
            })
          } else {
            edges.push({
              id: `e-start-${nodeId}`,
              source: 'start-1',
              target: nodeId,
              type: 'smoothstep',
            })
          }
        })

        const lastTask = mainTemplate.dag.tasks[mainTemplate.dag.tasks.length - 1]
        edges.push({
          id: 'e-end',
          source: `node-${mainTemplate.dag.tasks.length - 1}`,
          target: 'end-1',
          type: 'smoothstep',
        })
      }
    }

    return { nodes, edges }
  } catch (error) {
    console.error('Failed to parse Argo Workflow YAML:', error)
    return { nodes: [], edges: [] }
  }
}
