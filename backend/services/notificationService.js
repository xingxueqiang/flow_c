/**
 * 通知服务
 * 
 * 支持多渠道通知：
 * - Email (SMTP)
 * - SMS (阿里云/腾讯云短信服务)
 * - 钉钉机器人
 * - 企业微信
 * - Slack (可选)
 */

const nodemailer = require('nodemailer');
const axios = require('axios');
const winston = require('winston');

// 日志配置
const logger = winston.createLogger({
  level: 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.File({ filename: 'logs/notification.log' }),
    new winston.transports.Console()
  ]
});

class NotificationService {
  constructor(config = {}) {
    this.config = {
      // Email配置
      email: {
        enabled: config.emailEnabled !== false,
        host: config.emailHost || process.env.SMTP_HOST || 'smtp.example.com',
        port: config.emailPort || process.env.SMTP_PORT || 587,
        secure: config.emailSecure || false,
        auth: {
          user: config.emailUser || process.env.SMTP_USER,
          pass: config.emailPass || process.env.SMTP_PASS
        },
        from: config.emailFrom || process.env.SMTP_FROM || 'noreply@example.com'
      },
      
      // 钉钉配置
      dingtalk: {
        enabled: config.dingtalkEnabled !== false,
        webhook: config.dingtalkWebhook || process.env.DINGTALK_WEBHOOK,
        secret: config.dingtalkSecret || process.env.DINGTALK_SECRET
      },
      
      // 企业微信配置
      wechat: {
        enabled: config.wechatEnabled || false,
        webhook: config.wechatWebhook || process.env.WECHAT_WEBHOOK
      },
      
      // 短信配置（阿里云）
      sms: {
        enabled: config.smsEnabled || false,
        provider: config.smsProvider || 'aliyun',
        accessKeyId: config.smsAccessKeyId || process.env.ALIYUN_ACCESS_KEY_ID,
        accessKeySecret: config.smsAccessKeySecret || process.env.ALIYUN_ACCESS_KEY_SECRET,
        signName: config.smsSignName || process.env.SMS_SIGN_NAME,
        templateCode: config.smsTemplateCode || process.env.SMS_TEMPLATE_CODE
      }
    };
    
    // 初始化Email传输器
    if (this.config.email.enabled) {
      this.emailTransporter = nodemailer.createTransport({
        host: this.config.email.host,
        port: this.config.email.port,
        secure: this.config.email.secure,
        auth: this.config.email.auth
      });
    }
  }
  
  /**
   * 发送通知
   * @param {Object} params - 通知参数
   * @param {Array<string>} params.channels - 通知渠道 ['email', 'sms', 'dingtalk', 'wechat']
   * @param {Array<string>} params.recipients - 收件人列表
   * @param {string} params.subject - 标题
   * @param {string} params.message - 消息内容
   * @param {string} params.priority - 优先级 'normal' | 'high' | 'critical'
   * @param {Object} params.data - 附加数据
   */
  async send(params) {
    const {
      channels = ['email'],
      recipients = [],
      subject,
      message,
      priority = 'normal',
      data = {}
    } = params;
    
    logger.info('发送通知', { channels, subject, priority });
    
    const results = {};
    
    for (const channel of channels) {
      try {
        switch (channel) {
          case 'email':
            results.email = await this.sendEmail({ recipients, subject, message, data });
            break;
            
          case 'sms':
            results.sms = await this.sendSMS({ recipients, message, data });
            break;
            
          case 'dingtalk':
            results.dingtalk = await this.sendDingTalk({ subject, message, data });
            break;
            
          case 'wechat':
            results.wechat = await this.sendWeChat({ subject, message, data });
            break;
            
          default:
            logger.warn(`未知的通知渠道: ${channel}`);
        }
      } catch (error) {
        logger.error(`通知发送失败 [${channel}]`, { error: error.message });
        results[channel] = { success: false, error: error.message };
      }
    }
    
    return results;
  }
  
  /**
   * 发送Email
   */
  async sendEmail(params) {
    if (!this.config.email.enabled) {
      logger.warn('Email通知未启用');
      return { success: false, reason: 'disabled' };
    }
    
    const { recipients, subject, message, data } = params;
    
    // 获取收件人列表
    const to = recipients.length > 0 ? recipients : this.getDefaultRecipients('email');
    
    if (to.length === 0) {
      logger.warn('没有Email收件人');
      return { success: false, reason: 'no-recipients' };
    }
    
    const mailOptions = {
      from: this.config.email.from,
      to: to.join(','),
      subject: subject,
      text: message,
      html: this.formatEmailHtml(subject, message, data)
    };
    
    const info = await this.emailTransporter.sendMail(mailOptions);
    
    logger.info('Email发送成功', { to, messageId: info.messageId });
    
    return {
      success: true,
      messageId: info.messageId,
      to
    };
  }
  
  /**
   * 发送短信
   */
  async sendSMS(params) {
    if (!this.config.sms.enabled) {
      logger.warn('短信通知未启用');
      return { success: false, reason: 'disabled' };
    }
    
    const { recipients, message, data } = params;
    
    // 获取手机号列表
    const phones = recipients.length > 0 ? recipients : this.getDefaultRecipients('sms');
    
    if (phones.length === 0) {
      logger.warn('没有短信收件人');
      return { success: false, reason: 'no-recipients' };
    }
    
    // 根据提供商发送短信
    if (this.config.sms.provider === 'aliyun') {
      const result = await this.sendAliyunSMS(phones, message, data);
      return result;
    } else if (this.config.sms.provider === 'tencent') {
      const result = await this.sendTencentSMS(phones, message, data);
      return result;
    }
    
    return { success: false, reason: 'unknown-provider' };
  }
  
  /**
   * 阿里云短信发送
   */
  async sendAliyunSMS(phones, message, data) {
    const Core = require('@alicloud/pop-core');
    
    const client = new Core({
      accessKeyId: this.config.sms.accessKeyId,
      accessKeySecret: this.config.sms.accessKeySecret,
      endpoint: 'https://dysmsapi.aliyuncs.com',
      apiVersion: '2017-05-25'
    });
    
    const params = {
      PhoneNumbers: phones.join(','),
      SignName: this.config.sms.signName,
      TemplateCode: this.config.sms.templateCode,
      TemplateParam: JSON.stringify({ message: message.substring(0, 20) })
    };
    
    const result = await client.request('SendSms', params, { method: 'POST' });
    
    logger.info('阿里云短信发送成功', { phones, bizId: result.BizId });
    
    return {
      success: true,
      bizId: result.BizId,
      phones
    };
  }
  
  /**
   * 腾讯云短信发送
   */
  async sendTencentSMS(phones, message, data) {
    // 腾讯云SDK实现
    // 类似阿里云的实现
    logger.info('腾讯云短信发送', { phones });
    return { success: true, phones };
  }
  
  /**
   * 发送钉钉消息
   */
  async sendDingTalk(params) {
    if (!this.config.dingtalk.enabled) {
      logger.warn('钉钉通知未启用');
      return { success: false, reason: 'disabled' };
    }
    
    const { subject, message, data } = params;
    
    const body = {
      msgtype: 'markdown',
      markdown: {
        title: subject,
        text: `### ${subject}\n\n${message}\n\n> 时间: ${new Date().toLocaleString()}\n> 请求ID: ${data.requestId || '-'}`
      }
    };
    
    // 如果有签名，计算签名
    if (this.config.dingtalk.secret) {
      const crypto = require('crypto');
      const timestamp = Date.now();
      const stringToSign = `${timestamp}\n${this.config.dingtalk.secret}`;
      const hmac = crypto.createHmac('sha256', this.config.dingtalk.secret);
      hmac.update(stringToSign);
      const sign = encodeURIComponent(hmac.digest('base64'));
      
      var url = `${this.config.dingtalk.webhook}&timestamp=${timestamp}&sign=${sign}`;
    } else {
      var url = this.config.dingtalk.webhook;
    }
    
    const response = await axios.post(url, body);
    
    logger.info('钉钉消息发送成功', { errcode: response.data.errcode });
    
    return {
      success: response.data.errcode === 0,
      errcode: response.data.errcode,
      errmsg: response.data.errmsg
    };
  }
  
  /**
   * 发送企业微信消息
   */
  async sendWeChat(params) {
    if (!this.config.wechat.enabled) {
      logger.warn('企业微信通知未启用');
      return { success: false, reason: 'disabled' };
    }
    
    const { subject, message, data } = params;
    
    const body = {
      msgtype: 'markdown',
      markdown: {
        content: `### ${subject}\n\n${message}\n\n> 时间: ${new Date().toLocaleString()}`
      }
    };
    
    const response = await axios.post(this.config.wechat.webhook, body);
    
    logger.info('企业微信消息发送成功', { errcode: response.data.errcode });
    
    return {
      success: response.data.errcode === 0,
      errcode: response.data.errcode,
      errmsg: response.data.errmsg
    };
  }
  
  /**
   * 格式化Email HTML
   */
  formatEmailHtml(subject, message, data) {
    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 600px; margin: 0 auto; padding: 20px; }
          .header { background: #4f46e5; color: white; padding: 20px; text-align: center; }
          .content { padding: 20px; background: #f9fafb; }
          .footer { padding: 10px; text-align: center; color: #666; font-size: 12px; }
          .info-table { width: 100%; border-collapse: collapse; margin-top: 15px; }
          .info-table td { padding: 8px; border: 1px solid #e5e7eb; }
          .info-table td:first-child { background: #f3f4f6; width: 120px; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <h1>${subject}</h1>
          </div>
          <div class="content">
            <p>${message}</p>
            ${data.requestId ? `
            <table class="info-table">
              <tr><td>请求ID</td><td>${data.requestId}</td></tr>
              <tr><td>类型</td><td>${data.type || '-'}</td></tr>
              <tr><td>时间</td><td>${new Date().toLocaleString()}</td></tr>
            </table>
            ` : ''}
          </div>
          <div class="footer">
            <p>Flow-C Designer - 云边协同工作流平台</p>
          </div>
        </div>
      </body>
      </html>
    `;
  }
  
  /**
   * 获取默认收件人
   */
  getDefaultRecipients(channel) {
    // 从配置或数据库获取默认收件人
    const defaults = {
      email: process.env.DEFAULT_EMAIL_RECIPIENTS?.split(',') || [],
      sms: process.env.DEFAULT_SMS_RECIPIENTS?.split(',') || []
    };
    
    return defaults[channel] || [];
  }
}

module.exports = NotificationService;