require('dotenv').config();
const OpenAI = require("openai");

// 1. 定义具体的 API 调用函数
async function callDeepSeek(prompt, apiKey) {
    // DeepSeek API 的调用逻辑...
    const openai = new OpenAI({
        baseURL: 'https://api.deepseek.com',
        apiKey: process.env.DEEPSEEK_API_KEY,
    });
        const completion = await openai.chat.completions.create({
        messages: [{ role: "user", content: prompt}],
        model: "deepseek-chat",
    });

    console.log(completion.choices[0].message.content);

    
    const aiResult = completion.choices[0].message.content;
    console.log("Successfully received response from DeepSeek.");
    return completion; // 模拟返回
}

async function callOpenAI(prompt, apiKey) {
    // OpenAI API 的调用逻辑...
    console.log(`Calling OpenAI with prompt: ${prompt}`);
    return { result: `OpenAI processed: ${prompt}` }; // 模拟返回
}

// 2. 创建 API 服务注册表
const apiServiceRegistry = new Map();

// 将 tokenId 映射到对应的服务函数和所需密钥
apiServiceRegistry.set('1', { // tokenId 1 对应 DeepSeek
    handler: callDeepSeek,
    apiKey: process.env.DEEPSEEK_API_KEY 
});

apiServiceRegistry.set('2', { // tokenId 2 对应 OpenAI
    handler: callOpenAI,
    apiKey: process.env.OPENAI_API_KEY
});

// 导出注册表
module.exports = apiServiceRegistry;
