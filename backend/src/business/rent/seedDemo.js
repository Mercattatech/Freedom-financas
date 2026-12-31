require('dotenv').config();
const { runDemoSeed } = require('./services/demoSeed');

runDemoSeed()
  .then((res) => {
    console.log('✅ Demo seed Freedom Rent concluído:', JSON.stringify(res, null, 2));
    process.exit(0);
  })
  .catch((err) => {
    console.error('❌ Erro no demo seed:', err);
    process.exit(1);
  });
