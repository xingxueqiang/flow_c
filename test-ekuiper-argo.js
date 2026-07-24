const mqtt = require('mqtt')

const client = mqtt.connect('mqtt://localhost:31883')

client.on('connect', () => {
  console.log('Connected to EMQX broker')
  
  const trainingRequest = {
    action: 'train',
    modelName: 'resnet50',
    dataPath: 'minio://algo-models/training-data',
    timestamp: new Date().toISOString()
  }
  
  client.publish('edge/training/request', JSON.stringify(trainingRequest), (err) => {
    if (err) {
      console.error('Publish error:', err)
    } else {
      console.log('Training request sent:', JSON.stringify(trainingRequest, null, 2))
    }
    client.end()
  })
})

client.on('error', (err) => {
  console.error('MQTT error:', err)
  process.exit(1)
})
