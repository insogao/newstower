import axios from 'axios';

async function testCls() {
  try {
    const url = 'https://www.cls.cn/v1/roll/get_roll_list';
    const params = {
      app: 'CailianpressWeb',
      os: 'web',
      rn: 5, // fetch 5 items for test
      // last_time: Math.floor(Date.now() / 1000)
    };
    
    console.log('Fetching from:', url, 'with params:', params);
    
    const response = await axios.get(url, {
      params,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Referer': 'https://www.cls.cn/telegraph',
        'Accept': 'application/json, text/plain, */*',
        'Accept-Language': 'zh-CN,zh;q=0.9',
      }
    });
    
    console.log('Status Code:', response.status);
    console.log('Response Keys:', Object.keys(response.data));
    
    if (response.data.data) {
      console.log('Data count:', response.data.data.roll_data ? response.data.data.roll_data.length : 'no roll_data');
      if (response.data.data.roll_data && response.data.data.roll_data.length > 0) {
        console.log('First item structure:');
        console.log(JSON.stringify(response.data.data.roll_data[0], null, 2));
      }
    } else {
      console.log('Full response body:', response.data);
    }
  } catch (error) {
    console.error('Error during fetch:', error.message);
    if (error.response) {
      console.error('Response Status:', error.response.status);
      console.error('Response Data:', error.response.data);
    }
  }
}

testCls();
