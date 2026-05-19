import axios from 'axios';
import crypto from 'crypto';

function computeSign(paramStr) {
  const sha1 = crypto.createHash('sha1');
  sha1.update(paramStr);
  const sha1Result = sha1.digest('hex');
  const md5 = crypto.createHash('md5');
  md5.update(sha1Result);
  return md5.digest('hex');
}

async function testCategory() {
  const categories = ['watch', 'red', 'announcement', 'explain'];
  const lastTime = Math.floor(Date.now() / 1000);
  const sv = '7.7.5';
  const rn = 5;
  
  for (const category of categories) {
    try {
      // Sorting: app, category, last_time, os, rn, sv
      const paramParts = [
        `app=CailianpressWeb`,
        `category=${category}`,
        `last_time=${lastTime}`,
        `os=web`,
        `rn=${rn}`,
        `sv=${sv}`
      ];
      
      const paramStr = paramParts.join('&');
      const sign = computeSign(paramStr);
      
      const url = `https://www.cls.cn/v1/roll/get_roll_list?${paramStr}&sign=${sign}`;
      
      console.log(`Trying category=${category}...`);
      const response = await axios.get(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Referer': 'https://www.cls.cn/telegraph',
          'Accept': 'application/json, text/plain, */*',
        }
      });
      
      console.log(`Category ${category} Response Status:`, response.status, 'errno:', response.data.errno);
      if (response.data.data && response.data.data.roll_data) {
        console.log(`Fetched ${response.data.data.roll_data.length} items.`);
        if (response.data.data.roll_data.length > 0) {
          console.log(`First item brief:`, response.data.data.roll_data[0].brief.substring(0, 100));
        }
      }
    } catch (e) {
      console.error(`Error for category=${category}:`, e.message);
    }
  }
}

testCategory();
