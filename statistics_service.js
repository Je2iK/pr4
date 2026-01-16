const express = require('express');
const net = require('net');

const app = express();
app.use(express.json());

app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') {
        res.sendStatus(200);
    } else {
        next();
    }
});

function connectToDB() {
    return new Promise((resolve, reject) => {
        const client = new net.Socket();
        client.connect(7432, '127.0.0.1', () => {
            resolve(client);
        });
        client.on('error', (err) => {
            reject(err);
        });
    });
}

async function executeQuery(query) {
    try {
        const client = await connectToDB();
        
        return new Promise((resolve, reject) => {
            client.write(query);
            
            let data = '';
            client.on('data', (chunk) => {
                data += chunk.toString();
            });
            
            client.on('end', () => {
                client.destroy();
                resolve(data);
            });
            
            setTimeout(() => {
                client.destroy();
                resolve(data);
            }, 100);
        });
    } catch (error) {
        console.log('БД недоступна:', error.message);
        return null;
    }
}


app.post('/', async (req, res) => {
    const { ip, url, shortCode, timestamp } = req.body;
    
    if (!ip || !url || !shortCode || !timestamp) {
        return res.status(400).json({ error: 'проблема с данными, полей нет либо непонятно что' });
    }
    
    const insertQuery = `INSERT INTO таблица2 VALUES ('${ip}', '${url}', '${shortCode}', '${timestamp}')`;
    const result = await executeQuery(insertQuery);
    
    console.log(`статистика сохранена: ${ip} -> ${url} (${shortCode})`);
    res.status(200).json({ status: 'ok' });
});

app.post('/report', async (req, res) => {
    const { Dimensions } = req.body;
    
    if (!Dimensions || !Array.isArray(Dimensions)) {
        return res.status(400).json({ error: 'Неверный формат запроса' });
    }
    
    try {
        const report = await generateReport(Dimensions);
        res.json(report);
    } catch (error) {   
        console.error('Ошибка генерации отчета:', error);
        res.status(500).json({ error: 'Ошибка генерации отчета' });
    }
});

async function generateReport(dimensions) {
    const query = `SELECT ip, url, shortCode, timestamp FROM таблица2`;
    const result = await executeQuery(query);
    
    if (!result || result.trim() === '' || result.includes('NULL')) {
        return [];
    }
    
    const rows = result.trim().split('\n').filter(row => row.trim() && !row.includes('NULL'));
    const data = [];
    
    for (const row of rows) {
        if (row.includes('подключено к серверу') || row.includes('quit') || row.includes('db>')) continue;
        
        const parts = row.split(',');
        if (parts.length >= 4) {
            data.push({
                ip: parts[0],
                url: parts[1],
                shortCode: parts[2],
                timestamp: parseInt(parts[3])
            });
        }
    }
    
    return buildHierarchicalReport(data, dimensions);
}

function buildHierarchicalReport(data, dimensions) {
    const report = [];
    let idCounter = 1;
    
    function getTimeInterval(timestamp) {
        const date = new Date(timestamp);
        const minutes = date.getMinutes();
        const start = new Date(date.getTime());
        start.setMinutes(minutes, 0, 0);
        const end = new Date(start.getTime() + 60000);
        return `${start.getHours().toString().padStart(2, '0')}:${start.getMinutes().toString().padStart(2, '0')}-${end.getHours().toString().padStart(2, '0')}:${end.getMinutes().toString().padStart(2, '0')}`;
    }
    
    function getValue(item, dimension) {
        switch (dimension) {
            case 'URL': return `${item.url} (${item.shortCode})`;
            case 'SourceIP': return item.ip;
            case 'TimeInterval': return getTimeInterval(item.timestamp);
            default: return null;
        }
    }
    
    function buildLevel(items, dimensionIndex, parentId = null) {
        if (dimensionIndex >= dimensions.length) return;
        
        const dimension = dimensions[dimensionIndex];
        const groups = {};
        
        items.forEach(item => {
            const key = getValue(item, dimension);
            if (!groups[key]) groups[key] = [];
            groups[key].push(item);
        });
        
        Object.entries(groups).forEach(([key, groupItems]) => {
            const id = idCounter++;
            const entry = {
                Id: id,
                Pid: parentId,
                URL: dimension === 'URL' ? key : null,
                SourceIP: dimension === 'SourceIP' ? key : null,
                TimeInterval: dimension === 'TimeInterval' ? key : null,
                Count: groupItems.length
            };
            
            report.push(entry);
            buildLevel(groupItems, dimensionIndex + 1, id);
        });
    }
    
    buildLevel(data, 0);
    return report;
}

app.listen(3003, () => {
    console.log('cервис статистики запущен на http://localhost:3003');
});
