const express = require('express');
const net = require('net');
const { exec } = require('child_process');
const path = require('path');
const http = require('http');

const app = express();
app.set('trust proxy', true);
app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(express.static('.'));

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

function generateShortCode(url) {
    return new Promise((resolve, reject) => {
        exec(`./database/hash_generator "${url}"`, (error, stdout, stderr) => {
            if (error) {
                reject(error);
            } else {
                resolve(stdout.trim());
            }
        });
    });
}

async function shortenUrl(url) {
    const checkQuery = `SELECT колонка1, колонка2 FROM таблица1 WHERE колонка1 = '${url}'`;
    const checkResult = await executeQuery(checkQuery);
    
    console.log('ищем ссылку:', url);
    console.log('результат:', checkResult);
    
    if (checkResult && checkResult.trim() && !checkResult.includes('NULL')) {
        const parts = checkResult.trim().split(',');
        if (parts.length === 2) {
            const existingCode = parts[1];
            console.log('нашли код:', existingCode);
            return existingCode;
        }
    }
    
    const shortCode = await generateShortCode(url);
    console.log('хэшируем ссылку создаём код:', shortCode);
    
    const insertQuery = `INSERT INTO таблица1 VALUES ('${url}', '${shortCode}')`;
    const result = await executeQuery(insertQuery);
    console.log('результат:', result);
    
    return shortCode;
}

async function sendStatistics(ip, url, shortCode) {
    const timestamp = Date.now();
    const data = JSON.stringify({ ip, url, shortCode, timestamp });
    
    const options = {
        hostname: 'localhost',
        port: 3003,
        path: '/',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data)
        }
    };
    
    const req = http.request(options, (res) => {
        console.log(`Статистика отправлена: ${ip} -> ${url} (${shortCode})`);
    });
    
    req.on('error', (error) => {
        console.log('Ошибка отправки статистики:', error.message);
    });
    
    req.write(data);
    req.end();
}

async function getOriginalUrl(shortCode) {
    const query = `SELECT колонка1, колонка2 FROM таблица1 WHERE колонка2 = '${shortCode}'`;
    const result = await executeQuery(query);
    
    console.log('ищем код:', shortCode);
    console.log('результат:', result);
    
    if (result && result.trim() && !result.includes('NULL')) {
        const parts = result.trim().split(',');
        if (parts.length === 2) {
            const originalUrl = parts[0];
            console.log('нашли ссылку до сокращения:', originalUrl);
            return originalUrl;
        }
    }
    
    console.log('ссылка не найдена для кода:', shortCode);
    return null;
}

const htmlTemplate = `
<!DOCTYPE html>
<html>
<head>
    <title>Сокращение ссылок</title>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body { 
            font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; 
            background: url('backiee-319831-landscape.jpg') no-repeat center center fixed;
            background-size: cover;
            min-height: 100vh;
            padding: 20px;
            display: flex;
            justify-content: flex-start;
            align-items: flex-start;
            padding-top: 50px;
            padding-left: 50px;
        }
        
        .container {
            max-width: 500px; 
            width: 100%;
            background: rgba(255, 255, 255, 0.85);
            padding: 30px;
            border-radius: 15px;
            box-shadow: 0 15px 40px rgba(0, 0, 0, 0.2);
            backdrop-filter: blur(5px);
            text-align: center;
            border: 2px solid rgba(255, 255, 255, 0.3);
        }
        
        h1 {
            color: #2c3e50;
            margin-bottom: 30px;
            font-size: 2.5rem;
            text-shadow: 0 2px 4px rgba(0, 0, 0, 0.1);
        }
        
        img {
            border-radius: 15px;
            margin: 20px 0;
            box-shadow: 0 10px 30px rgba(0, 0, 0, 0.2);
        }
        
        form {
            margin: 30px 0;
        }
        
        input[type="url"] { 
            width: 100%;
            max-width: 400px;
            padding: 15px 20px;
            margin-top: 20px;
            border: 2px solid #e9ecef;
            border-radius: 12px;
            font-size: 16px;
            transition: all 0.3s ease;
            background: rgba(255, 255, 255, 0.9);
        }
        
        input[type="url"]:focus {
            outline: none;
            border-color: #4facfe;
            box-shadow: 0 0 20px rgba(79, 172, 254, 0.3);
            transform: translateY(-2px);
        }
        
        input[type="submit"] {
            width: 100%;
            max-width: 400px;
            height: 60px;
            background: linear-gradient(135deg, #ff6b6b, #ee5a52);
            border: none;
            border-radius: 12px;
            color: white;
            font-size: 16px;
            font-weight: 600;
            cursor: pointer;
            margin-top: 20px;
            transition: all 0.3s ease;
            text-transform: uppercase;
            letter-spacing: 1px;
        }
        
        input[type="submit"]:hover {
            background: linear-gradient(135deg, #ee5a52, #ff6b6b);
            transform: translateY(-3px);
            box-shadow: 0 15px 35px rgba(238, 90, 82, 0.4);
        }
        
        input[type="submit"]:active {
            transform: translateY(-1px);
        }
        
        .stats-link {
            display: inline-block;
            padding: 12px 24px;
            background: linear-gradient(135deg, #4facfe, #00f2fe);
            color: white;
            text-decoration: none;
            border-radius: 10px;
            margin: 20px 0;
            transition: all 0.3s ease;
            font-weight: 500;
        }
        
        .stats-link:hover {
            transform: translateY(-2px);
            box-shadow: 0 10px 25px rgba(79, 172, 254, 0.4);
        }
        
        p {
            color: #6c757d;
            font-style: italic;
            margin: 20px 0;
            font-size: 1.1rem;
        }
        
        .result { 
            margin-top: 30px;
            padding: 25px;
            background: linear-gradient(135deg, #f8f9fa, #e9ecef);
            border-radius: 15px;
            border: 1px solid #dee2e6;
            box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.1);
        }
        
        .result p {
            color: #495057;
            margin: 10px 0;
        }
        
        .result strong {
            color: #2c3e50;
        }
        
        .result a {
            color: #4facfe;
            text-decoration: none;
            font-weight: 600;
            word-break: break-all;
            padding: 8px 12px;
            background: rgba(79, 172, 254, 0.1);
            border-radius: 6px;
            display: inline-block;
            margin-top: 10px;
            transition: all 0.3s ease;
        }
        
        .result a:hover {
            background: rgba(79, 172, 254, 0.2);
            transform: translateY(-1px);
        }
        
        @media (max-width: 768px) {
            body {
                justify-content: center;
                align-items: center;
                padding: 20px;
            }
            
            .container {
                margin: 0;
                padding: 25px 20px;
                max-width: 90%;
            }
            
            h1 {
                font-size: 2rem;
            }
            
            img {
                width: 150px;
                height: 150px;
            }
        }
    </style>
</head>
<body>
    <div class="container">
        <h1>Сокращение ссылок</h1>
        <img src="jesus-minions.gif" width="200" height="200" />
        <form method="post">
            <input type="url" name="url" placeholder="Введите ссылку для сокращения" required>
            <input type="submit" value="НЕБОЛЬШАЯ КРАСНАЯ КНОПКА SUBMIT">
        </form>
        
        <div>
            <a href="/report" class="stats-link">
                Статистика переходов
            </a>
        </div>
        
        <p>До нового года далековато, щас рождество</p>
        
        {{RESULT}}
        
    </div>
</body>
</html>
`;

app.get('/', (req, res) => {
    res.send(htmlTemplate.replace('{{RESULT}}', ''));
});

app.post('/', async (req, res) => {
    const { url } = req.body;
    
    if (url) {
        const shortCode = await shortenUrl(url);
        const shortUrl = `${req.protocol}://${req.get('host')}/${shortCode}`;
        
        const resultHtml = `
            <div class="result">
                <p><strong>Короткая ссылка:</strong></p>
                <p><a href="${shortUrl}" target="_blank">${shortUrl}</a></p>
            </div>
        `;
        
        res.send(htmlTemplate.replace('{{RESULT}}', resultHtml));
    } else {
        res.redirect('/');
    }
});

app.get('/favicon.ico', (req, res) => {
    res.status(204).end();
});

app.get('/report', (req, res) => {
    res.sendFile(__dirname + '/reports.html');
});

app.post('/report', async (req, res) => {
    const data = JSON.stringify(req.body);
    
    const options = {
        hostname: 'localhost',
        port: 3003,
        path: '/report',
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(data)
        }
    };
    
    const proxyReq = http.request(options, (proxyRes) => {
        let responseData = '';
        
        proxyRes.on('data', (chunk) => {
            responseData += chunk;
        });
        
        proxyRes.on('end', () => {
            res.setHeader('Content-Type', 'application/json');
            res.status(proxyRes.statusCode).send(responseData);
        });
    });
    
    proxyReq.on('error', (error) => {
        console.error('Ошибка получения отчета:', error);
        res.status(500).json({ error: 'Ошибка получения отчета' });
    });
    
    proxyReq.write(data);
    proxyReq.end();
});

app.get('/:shortCode', async (req, res) => {
    const { shortCode } = req.params;
    const originalUrl = await getOriginalUrl(shortCode);
    
    if (originalUrl) {
        const clientIP = req.headers['x-forwarded-for'] || 
                        req.headers['x-real-ip'] || 
                        req.connection.remoteAddress || 
                        req.socket.remoteAddress || 
                        (req.connection.socket ? req.connection.socket.remoteAddress : null) || 
                        '127.0.0.1';
        
        await sendStatistics(clientIP, originalUrl, shortCode);
        
        res.redirect(originalUrl);
    } else {
        res.status(404).send('ссылка не найдена');
    }
});


app.listen(3000, '0.0.0.0', () => {
    console.log(`сайт запущен на http://0.0.0.0:3000`);
    console.log('подключена к бдшке, которая работает на 7432 порту');
});
