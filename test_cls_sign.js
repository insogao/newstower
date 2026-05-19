import axios from 'axios';
import crypto from 'crypto';

function computeSign(paramStr) {
  // Step 1: SHA1
  const sha1 = crypto.createHash('sha1');
  sha1.update(paramStr);
  const sha1Result = sha1.digest('hex');
  
  // Step 2: MD5
  const md5 = crypto.createHash('md5');
  md5.update(sha1Result);
  return md5.digest('hex');
}

async function testSign() {
  const versions = ['7.7.5', '8.4.6', '9.0.0', '7.7.2', '8.2.2'];
  const rns = [20, 10, 5];
  const lastTime = Math.floor(Date.now() / 1000);
  
  for (const sv of versions) {
    for (const rn of rns) {
      try {
        // Construct sorted parameters
        // Alphabetical: app, last_time, os, rn, sv
        const paramParts = [
          `app=CailianpressWeb`,
          `last_time=${lastTime}`,
          `os=web`,
          `rn=${rn}`,
          `sv=${sv}`
        ];
        
        const paramStr = paramParts.join('&');
        const sign = computeSign(paramStr);
        
        const url = `https://www.cls.cn/v1/roll/get_roll_list?${paramStr}&sign=${sign}`;
        
        console.log(`Trying sv=${sv}, rn=${rn}...`);
        
        const response = await axios.get(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
            'Referer': 'https://www.cls.cn/telegraph',
            'Accept': 'application/json, text/plain, */*',
            'Accept-Language': 'zh-CN,zh;q=0.9',
          }
        });
        
        if (response.data.errno === '10012') {
          console.log(`Failed with 10012: Sign error for sv=${sv}, rn=${rn}`);
        } else {
          console.log(`SUCCESS! sv=${sv}, rn=${rn}`);
          console.log('Response keys:', Object.keys(response.data));
          console.log('Response Data:', JSON.stringify(response.data.data).substring(0, 500));
          return; // stop once we find a working combination
        }
      } catch (e) {
        console.error(`Error for sv=${sv}, rn=${rn}:`, e.message);
      }
    }
  }
}

testSign();
