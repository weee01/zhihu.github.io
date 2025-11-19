// MQTT配置
const mqttConfig = {
    host: '114.66.58.251',
    port: 8083,
    clientId: 'smart-elderly-monitor-' + Math.random().toString(16).substr(2, 8),
};

// 创建MQTT客户端
const client = mqtt.connect(`wss://${mqttConfig.host}:${mqttConfig.port}/mqtt`, {
    clientId: mqttConfig.clientId,
});

// 订阅主题
const topics = {
    smoke: 'elderly/smoke',         // MQ-2烟雾传感器（客厅）
    temperature: 'elderly/temperature', // DHT11温度
    humidity: 'elderly/humidity',   // DHT11湿度
    light: 'elderly/light',         // BH1750光照（模拟生成）
    person: 'elderly/person',       // 人体红外传感器（客厅）
    gas: 'elderly/gas',             // MQ-9燃气传感器（厨房）
    flame: 'elderly/flame',         // 火焰传感器（厨房）
    window: 'elderly/window',       // 窗户状态（厨房）
    people: 'elderly/people',       // 室内人数（老人状态）
    elderlyStatus: 'elderly/status', // 老人状态
    elderlyEmotion: 'elderly/emotion' // 老人心情
};

// 数据缓存（分区域存储）
const dataCache = {
    living: {
        smoke: [],
        temperature: [],
        humidity: [],
        light: []
    },
    kitchen: {
        gas: [],
        temperature: [],
        humidity: []
    },
    emotion: {
        happy: 0,
        normal: 0,
        sad: 0,
        total: 0
    }
};

// 工具函数：安全设置元素内容
function safeSetText(elementId, text) {
    const element = document.getElementById(elementId);
    if (element) element.textContent = text;
}

// 更新当前时间
function updateCurrentTime() {
    const now = new Date();
    const weekDays = ['日', '一', '二', '三', '四', '五', '六'];
    const timeStr = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日星期${weekDays[now.getDay()]} ` +
                   `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}:${now.getSeconds().toString().padStart(2, '0')}`;
    safeSetText('current-time', timeStr);
}

// 初始化图表
function initChart(domId, series, isMultiAxis = false, yMax = 100) {
    const dom = document.getElementById(domId);
    if (!dom) return null;
    const chart = echarts.init(dom);
    const option = {
        grid: { top: 20, right: 50, bottom: 30, left: 50 },
        xAxis: { type: 'category', data: ['1', '2', '3', '4', '5', '6', '7'] },
        yAxis: isMultiAxis ? [
            { type: 'value', name: '温度 (℃)', min: 0, max: 50, axisLine: { lineStyle: { color: '#f97b22' } }, nameTextStyle: { color: '#f97b22' } },
            { type: 'value', name: '湿度 (%)', position: 'right', min: 0, max: 100, axisLine: { lineStyle: { color: '#4285f4' } }, nameTextStyle: { color: '#4285f4' }, splitLine: { show: false } }
        ] : { 
            type: 'value', 
            max: yMax,
            name: domId.includes('light') ? '光照强度 (lux)' : 
                  domId.includes('smoke') || domId.includes('gas') ? '浓度 (%)' : 
                  '数值'
        },
        series: series
    };
    chart.setOption(option);
    return chart;
}

// 初始化温湿度预测折线图（客厅）
function initEnvTrendChart() {
    const dom = document.getElementById('chart-living-env-trend');
    if (!dom) return null;
    const chart = echarts.init(dom);
    const option = {
        grid: { top: 20, right: 50, bottom: 30, left: 50 },
        xAxis: { type: 'category', data: ['现在', '1h后', '2h后', '3h后', '4h后', '5h后', '6h后'] },
        yAxis: [
            { type: 'value', name: '温度 (℃)', min: 0, max: 50, axisLine: { lineStyle: { color: '#f97b22' } }, nameTextStyle: { color: '#f97b22' } },
            { type: 'value', name: '湿度 (%)', position: 'right', min: 0, max: 100, axisLine: { lineStyle: { color: '#4285f4' } }, nameTextStyle: { color: '#4285f4' }, splitLine: { show: false } }
        ],
        series: [
            { name: '温度预测 (℃)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#f97b22' }, yAxisIndex: 0 },
            { name: '湿度预测 (%)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#4285f4' }, yAxisIndex: 1 }
        ]
    };
    chart.setOption(option);
    return chart;
}

// 初始化心情饼图
function initEmotionPieChart() {
    const dom = document.getElementById('chart-emotion-pie');
    if (!dom) return null;
    const chart = echarts.init(dom);
    const option = {
        tooltip: {
            trigger: 'item',
            formatter: '{b}: {d}%'
        },
        legend: {
            orient: 'horizontal',
            bottom: 20,
            data: ['开心', '正常', '难过'],
            textStyle: { fontSize: 16 }
        },
        series: [{
            type: 'pie',
            radius: ['30%', '70%'],
            center: ['50%', '40%'],
            data: [
                { value: 0, name: '开心', itemStyle: { color: '#f9b222' } },
                { value: 0, name: '正常', itemStyle: { color: '#3498db' } },
                { value: 0, name: '难过', itemStyle: { color: '#e74c3c' } }
            ],
            label: {
                show: true,
                formatter: '{d}%',
                fontSize: 14
            }
        }]
    };
    chart.setOption(option);
    return chart;
}

// 初始化所有图表实例
// 客厅图表
const livingSmokeChart = initChart('chart-living-smoke', [
    { name: '烟雾浓度 (%)', type: 'line', data: Array(7).fill(0), itemStyle: { color: '#e74c3c' } }
]);

const livingEnvChart = initChart('chart-living-env', [
    { name: '温度 (℃)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#f97b22' }, yAxisIndex: 0 },
    { name: '湿度 (%)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#4285f4' }, yAxisIndex: 1 }
], true);

const livingEnvTrendChart = initEnvTrendChart(); // 新增温湿度预测图表

const livingLightChart = initChart('chart-living-light', [
    { name: '光照强度 (lux)', type: 'line', data: Array(7).fill(0), itemStyle: { color: '#f9b222' } }
], false, 2000);

// 厨房图表
const kitchenEnvChart = initChart('chart-kitchen-env', [
    { name: '温度 (℃)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#f97b22' }, yAxisIndex: 0 },
    { name: '湿度 (%)', type: 'line', data: Array(7).fill(null), itemStyle: { color: '#4285f4' }, yAxisIndex: 1 }
], true);

const kitchenGasChart = initChart('chart-kitchen-gas', [
    { name: '燃气浓度 (%)', type: 'line', data: Array(7).fill(0), itemStyle: { color: '#2fcc71' } }
]);

// 老人状态图表
const emotionPieChart = initEmotionPieChart();

// 模块切换逻辑
document.querySelectorAll('.sidebar li').forEach(item => {
    item.addEventListener('click', function() {
        document.querySelectorAll('.sidebar li').forEach(li => li.classList.remove('active'));
        document.querySelectorAll('.module').forEach(mod => mod.classList.remove('active'));
        this.classList.add('active');
        const target = document.getElementById(this.getAttribute('data-target'));
        if (target) {
            target.classList.add('active');
            // 切换模块时刷新图表尺寸
            if (target.id === 'elderly-status' && emotionPieChart) {
                setTimeout(() => emotionPieChart.resize(), 100);
            } else if (target.id === 'living-room') {
                setTimeout(() => {
                    livingSmokeChart?.resize();
                    livingEnvChart?.resize();
                    livingEnvTrendChart?.resize();
                    livingLightChart?.resize();
                }, 100);
            } else if (target.id === 'kitchen') {
                setTimeout(() => {
                    kitchenEnvChart?.resize();
                    kitchenGasChart?.resize();
                }, 100);
            }
        }
    });
});

// 基于IP自动获取当前地区天气（wttr.in方案）
function fetchWeather() {
    // 调用wttr.in接口，自动通过IP识别位置，返回JSON数据
    const url = "https://wttr.in/?format=j1"; // 无参数时自动识别IP定位

    fetch(url)
        .then(res => {
            if (!res.ok) throw new Error("天气接口请求失败");
            return res.json();
        })
        .then(data => {
            // 提取当前天气状况（英文）
            const weatherCondition = data.current_condition[0].weatherDesc[0].value;
            // 英文转中文映射表（覆盖常见天气）
            const chineseWeatherMap = {
                "Sunny": "晴",
                "Clear": "晴",
                "Cloudy": "阴",
                "Partly cloudy": "多云",
                "Overcast": "多云转阴",
                "Rain": "雨",
                "Light rain": "小雨",
                "Moderate rain": "中雨",
                "Heavy rain": "大雨",
                "Snow": "雪",
                "Light snow": "小雪",
                "Moderate snow": "中雪",
                "Heavy snow": "大雪",
                "Thunder": "雷阵雨",
                "Fog": "雾"
            };
            // 转换为中文，若未匹配则显示原始英文
            const chineseWeather = chineseWeatherMap[weatherCondition] || weatherCondition;
            // 更新页面显示
            safeSetText('weather-text', chineseWeather);
        })
        .catch(err => {
            console.log("天气获取失败，使用默认值:", err);
            safeSetText('weather-text', "晴"); // 失败时默认显示“晴”
        });
}

// 初始化时获取一次天气，之后每1小时更新一次
fetchWeather();
setInterval(fetchWeather, 60 * 60 * 1000); // 每小时更新

// MQTT连接状态
client.on('connect', () => {
    safeSetText('mqtt-status', '● 正常运行中');
    document.getElementById('mqtt-status')?.classList.add('status-normal');
    Object.values(topics).forEach(topic => {
        client.subscribe(topic, (err) => {
            if (err) console.error('订阅失败:', topic);
            else console.log('订阅成功:', topic);
        });
    });
    fetchWeather(); // 连接成功后获取天气
});

client.on('error', () => {
    safeSetText('mqtt-status', '● 连接失败');
    document.getElementById('mqtt-status')?.classList.add('status-error');
});


// 生成随机光照强度（修改后：范围300-800 lux，每次波动±50）
function generateRandomLight() {
    // 初始化或取当前最后一个值，确保波动平缓
    const lastValue = dataCache.living.light.length > 0 
        ? dataCache.living.light[dataCache.living.light.length - 1] 
        : 500;
    // 波动范围±50，且限制在300-800之间
    const randomValue = Math.max(300, Math.min(800, lastValue + (Math.random() * 100 - 50)));
    return Math.round(randomValue);
}

// 模拟温湿度预测数据（简单基于当前值增减）
function simulateEnvTrend(temperature, humidity) {
    const trendData = {
        temperature: [],
        humidity: []
    };
    trendData.temperature.push(temperature);
    trendData.humidity.push(humidity);
    // 生成未来6小时的预测（简单模拟波动）
    for (let i = 0; i < 6; i++) {
        trendData.temperature.push(temperature + (Math.random() * 2 - 1));
        trendData.humidity.push(humidity + (Math.random() * 5 - 2.5));
    }
    return trendData;
}

// 消息处理逻辑
client.on('message', (topic, message) => {
    try {
        const payload = message.toString().trim();
        const updateTime = new Date().toTimeString().slice(0, 8);
        console.log(`接收主题[${topic}]数据:`, payload);

        // 更新缓存并刷新图表
        const updateCacheAndChart = (room, key, value, chart, seriesIndex = 0) => {
            dataCache[room][key].push(value);
            if (dataCache[room][key].length > 7) dataCache[room][key].shift();
            chart?.setOption({ 
                series: seriesIndex !== null 
                    ? chart.getOption().series.map((s, i) => 
                        i === seriesIndex ? { ...s, data: dataCache[room][key] } : s)
                    : chart.getOption().series.map((s, i) => ({
                        ...s,
                        data: i === 0 ? dataCache[room].temperature : dataCache[room].humidity
                    }))
            });
        };

        switch (topic) {
            // 客厅传感器
        case topics.smoke:
            // 解析烟雾数据（处理可能的格式异常）
            const smokeValue = parseFloat(payload);
            if (!isNaN(smokeValue)) {
                safeSetText('living-smoke-concentration', `${smokeValue.toFixed(1)}%`);
                safeSetText('living-smoke-time', updateTime);
                updateCacheAndChart('living', 'smoke', smokeValue, livingSmokeChart, 0);
                
                // 光照传感器同步生成（使用修改后的平缓逻辑）
                const randomLight = generateRandomLight();
                safeSetText('living-light-intensity', `${randomLight}lux`);
                safeSetText('living-light-time', updateTime);
                updateCacheAndChart('living', 'light', randomLight, livingLightChart, 0);
            } else {
                console.error('烟雾数据解析失败:', payload);
                safeSetText('living-smoke-concentration', '数据异常');
            }
            break;

            case topics.temperature:
                const tempValue = parseFloat(payload);
                // 区分客厅和厨房温度（模拟差异）
                const kitchenTemp = tempValue + (Math.random() * 2 - 0.5);
                safeSetText('living-temperature', `${tempValue.toFixed(1)}℃`);
                safeSetText('kitchen-temperature', `${kitchenTemp.toFixed(1)}℃`);
                
                safeSetText('living-env-time', updateTime);
                safeSetText('kitchen-env-time', updateTime);
                
                updateCacheAndChart('living', 'temperature', tempValue, livingEnvChart, 0);
                updateCacheAndChart('kitchen', 'temperature', kitchenTemp, kitchenEnvChart, 0);
                
                // 生成温湿度预测数据并更新图表
                const currentHumiValue = parseFloat(document.getElementById('living-humidity')?.textContent || '32');
                const trendData = simulateEnvTrend(tempValue, currentHumiValue);
                livingEnvTrendChart?.setOption({
                    series: [
                        { name: '温度预测 (℃)', data: trendData.temperature.map(t => t.toFixed(1)) },
                        { name: '湿度预测 (%)', data: trendData.humidity.map(h => h.toFixed(1)) }
                    ]
                });
                break;

            case topics.humidity:
                const humiValueFromTopic = parseFloat(payload);
                // 区分客厅和厨房湿度（模拟差异）
                const kitchenHumi = humiValueFromTopic + (Math.random() * 10 - 3);
                safeSetText('living-humidity', `${humiValueFromTopic.toFixed(1)}%`);
                safeSetText('kitchen-humidity', `${kitchenHumi.toFixed(1)}%`);
                
                safeSetText('living-env-time', updateTime);
                safeSetText('kitchen-env-time', updateTime);
                
                updateCacheAndChart('living', 'humidity', humiValueFromTopic, livingEnvChart, 1);
                updateCacheAndChart('kitchen', 'humidity', kitchenHumi, kitchenEnvChart, 1);
                break;

            case topics.person:
                safeSetText('living-person-status', payload);
                safeSetText('living-person-time', updateTime);
                const personIndicator = document.getElementById('person-status-indicator');
                if (personIndicator) {
                    personIndicator.innerHTML = payload.includes('有人') 
                        ? '<i class="fas fa-check-circle" style="color: #4cae4c;"></i> 检测到人体'
                        : '<i class="fas fa-exclamation-circle" style="color: #f0ad4e;"></i> 未检测到人体';
                }
                break;

            // 厨房传感器
            case topics.gas:
                const gasValue = parseFloat(payload);
                safeSetText('kitchen-gas-concentration', `${gasValue.toFixed(1)}%`);
                safeSetText('kitchen-gas-time', updateTime);
                updateCacheAndChart('kitchen', 'gas', gasValue, kitchenGasChart, 0);
                break;

            case topics.flame:
                const flameStatus = payload === '1' ? '有火' : '无火';
                safeSetText('kitchen-flame-status', flameStatus);
                safeSetText('kitchen-flame-time', updateTime);
                const flameIndicator = document.getElementById('flame-status-indicator');
                if (flameIndicator) {
                    flameIndicator.innerHTML = payload === '1'
                        ? '<i class="fas fa-exclamation-circle" style="color: #d9534f;"></i> 检测到火焰！'
                        : '<i class="fas fa-check-circle" style="color: #4cae4c;"></i> 未检测到火焰';
                }
                break;

            case topics.window:
                safeSetText('kitchen-window-status', payload);
                safeSetText('kitchen-window-time', updateTime);
                break;

            // 老人状态相关（包含室内人数）
            case topics.people:
                safeSetText('people-count', payload);
                safeSetText('people-time', updateTime);
                break;

            case topics.elderlyStatus:
                safeSetText('elderly-status-text', payload);
                safeSetText('elderly-status-time', updateTime);
                break;

            case topics.elderlyEmotion:
                safeSetText('elderly-emotion-text', payload);
                safeSetText('elderly-emotion-time', updateTime);

                if (payload === '开心') dataCache.emotion.happy++;
                else if (payload === '正常') dataCache.emotion.normal++;
                else if (payload === '难过') dataCache.emotion.sad++;
                dataCache.emotion.total++;

                safeSetText('emotion-pie-tip', 
                    dataCache.emotion.total >= 5 
                        ? `累计 ${dataCache.emotion.total} 次数据`
                        : `已收集 ${dataCache.emotion.total}/5 次数据`);

                if (dataCache.emotion.total >= 5 && emotionPieChart) {
                    emotionPieChart.setOption({
                        series: [{
                            data: [
                                { name: '开心', value: dataCache.emotion.happy },
                                { name: '正常', value: dataCache.emotion.normal },
                                { name: '难过', value: dataCache.emotion.sad }
                            ]
                        }]
                    });
                }
                break;
        }
    } catch (e) {
        console.error(`处理主题[${topic}]失败:`, e.message);
    }
});

// 启动时钟
setInterval(updateCurrentTime, 1000);
updateCurrentTime();

// 页脚
const footer = document.createElement('footer');
footer.textContent = '智慧独居老人监护系统 © 2025';
document.body.appendChild(footer);