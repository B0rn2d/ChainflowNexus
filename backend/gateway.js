require('dotenv').config();
const express = require('express');
const { ethers } = require('ethers');
const axios = require('axios');
const cors = require('cors');
const OpenAI = require("openai");
const jwt = require('jsonwebtoken');
const apiServiceRegistry = require('./api-services.js');

const JWT_SECRET = process.env.JWT_SECRET || 'a-very-secret-key-for-testing';

const app = express();
app.use(express.json());
app.use(cors());    

// --- 配置 ---
const PORT = process.env.PORT || 3000;
const MONAD_RPC_URL = "https://testnet-rpc.monad.xyz/";
const GATEWAY_WALLET_PRIVATE_KEY = process.env.GATEWAY_WALLET_PRIVATE_KEY;
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY;
const contractABI = require('./ABI.js')

// --- Ethers.js 设置 ---
const provider = new ethers.JsonRpcProvider(MONAD_RPC_URL);
const gatewayWallet = new ethers.Wallet(GATEWAY_WALLET_PRIVATE_KEY, provider);
const contract = new ethers.Contract(CONTRACT_ADDRESS, contractABI, gatewayWallet);

console.log(`Gateway Node is running with address: ${gatewayWallet.address}`);
console.log(`Connected to contract at: ${CONTRACT_ADDRESS}`);


// --- 新增：登录路由 ---
app.post('/api/login', async (req, res) => {
    const { userAddress, signature, message } = req.body;
    try {
        // 验证签名
        const recoveredAddress = ethers.verifyMessage(message, signature);
        if (recoveredAddress.toLowerCase() !== userAddress.toLowerCase()) {
            return res.status(401).json({ error: "Signature verification failed." });
        }

        // 验证通过，生成 JWT 会话令牌
        const token = jwt.sign(
            { address: userAddress }, // Payload: 令牌中包含的数据
            JWT_SECRET,               // Secret Key: 用于签发和验证令牌
            { expiresIn: '24h' }      // Options: 设置过期时间
        );
        console.log("logging success")

        // 返回令牌给前端
        res.json({ success: true, token });
    } catch (error) {
        res.status(500).json({ error: "Login failed." });
    }
});

app.get('/api/verify-token', authenticateToken, (req, res) => {
    // 因为 authenticateToken 中间件已经成功执行，
    // 我们可以从 req.user 中安全地获取到用户信息。
    // 这证明了 Token 是有效的。
    res.json({ 
        success: true, 
        user: req.user // 返回包含地址的用户信息，例如 { address: '0x...' }
    });
});

// --- 登陆校验 ---
function authenticateToken(req, res, next) {
    const authHeader = req.headers['authorization'];
    const token = authHeader && authHeader.split(' ')[1]; // Bearer TOKEN

    if (token == null) return res.sendStatus(401); // 如果没有 token，拒绝访问

    jwt.verify(token, JWT_SECRET, (err, user) => {
        if (err) return res.sendStatus(403); // 如果 token 无效或过期，拒绝访问
        req.user = user;
        next();
    });
}

// --- API 端点 ---
app.post('/api/call', authenticateToken, async (req, res) => {
    // const { userAddress, tokenId, prompt, signature } = req.body;

    const userAddress = req.user.address; 
    const { tokenId, prompt } = req.body;

    console.log("Success accept request");
    console.log("userAddress: " + userAddress)

    try {
        // 检查链上余额 
        const balance = await contract.balanceOf(userAddress, tokenId);
        if (balance < 1) {
            return res.status(402).json({ error: "Insufficient API call credits." });
        }
        console.log(`User has ${balance.toString()} credits. Proceeding...`);

		// 从注册表中查找对应的服务
        const service = apiServiceRegistry.get(tokenId.toString());
        if (!service) {
            return res.status(404).json({ error: `API service for tokenId ${tokenId} not found or configured.` });
        }
		console.log(`User ${userAddress} is calling service for tokenId ${tokenId}`);
        const apiResult = await service.handler(prompt, service.apiKey);

        // 异步在链上扣费
        // 不等待交易确认，立即返回结果给用户以获得最佳体验
        contract.consume(userAddress, tokenId, 1)
            .then(tx => {
                console.log(`Consume transaction sent. Hash: ${tx.hash}`);
                // TODO 监听交易确认并处理失败情况
            })
            .catch(err => {
                console.error(`Error sending consume transaction for ${userAddress}:`, err.message);
                // TODO 需要一个重试或补偿机制
            });

        // 更新：直接返回api原始数据，方便通过接口直接调用
        res.json({ success: true, response: apiResult });

    } catch (error) {
        console.error("An error occurred:", error.message);
        res.status(500).json({ error: "An internal server error occurred." });
    }
});

app.listen(PORT, () => {
    console.log(`Gateway server listening on port ${PORT}`);
});
