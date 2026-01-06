// SLACK MESSAGE SCRAPER - WORKING VERSION
// Instructions:
// 1. Open Slack in Chrome/Edge browser
// 2. Navigate to the channel or DM you want to scrape
// 3. Press F12 to open DevTools
// 4. Click the "Console" tab
// 5. Copy this ENTIRE file and paste it into the Console
// 6. Press Enter
// 7. Type: await scrapeSlackMessages()
// 8. Wait for it to finish - JSON file will download automatically

(async function() {
    class SlackScraperImproved {
        constructor() {
            this.messages = [];
            this.messageIds = new Set();
            this.scrollContainer = null;
        }

        async init() {
            console.log('🚀 Initializing Slack Scraper...');
            this.scrollContainer = this.findMessagePane();
            if (!this.scrollContainer) {
                throw new Error('Could not find Slack message pane. Make sure you are viewing a channel or DM.');
            }
            this.channelInfo = this.extractChannelInfo();
            console.log('✅ Scraper initialized');
            console.log('📍 Channel/DM:', this.channelInfo.name);
            return this;
        }

        findMessagePane() {
            const messagePane = document.querySelector('.p-message_pane');
            if (!messagePane) {
                console.error('❌ Could not find .p-message_pane');
                return null;
            }
            const scrollContainer = messagePane.querySelector('.c-scrollbar__hider') || 
                                   messagePane.querySelector('[data-qa="slack_kit_scrollbar"]') || 
                                   messagePane;
            console.log('✅ Found message pane');
            return scrollContainer;
        }

        extractChannelInfo() {
            const selectors = [
                '.p-ia__view_header__channel_title',
                '[data-qa="channel_header_name"]',
                '[data-qa="dm_title"]',
                '.p-channel_header__title'
            ];
            let name = 'Unknown';
            for (const selector of selectors) {
                const element = document.querySelector(selector);
                if (element && element.textContent.trim()) {
                    name = element.textContent.trim();
                    break;
                }
            }
            return {
                name: name,
                url: window.location.href,
                timestamp: new Date().toISOString()
            };
        }

        isActualMessage(item) {
            const hasMessageBlocks = !!item.querySelector('.c-message_kit__blocks');
            const hasSender = !!item.querySelector('.c-message__sender');
            const hasAvatar = !!item.querySelector('.c-avatar');
            const hasTimestamp = !!item.querySelector('[data-ts]');
            return hasMessageBlocks && (hasSender || hasAvatar) && hasTimestamp;
        }

        formatTimestamp(timestamp) {
            try {
                const date = new Date(parseFloat(timestamp) * 1000);
                return {
                    full: date.toISOString(),
                    date: date.toLocaleDateString('en-US', { 
                        year: 'numeric', 
                        month: 'short', 
                        day: 'numeric' 
                    }),
                    time: date.toLocaleTimeString('en-US', { 
                        hour: '2-digit', 
                        minute: '2-digit' 
                    }),
                    unix: timestamp
                };
            } catch (e) {
                return {
                    full: null,
                    date: null,
                    time: null,
                    unix: timestamp
                };
            }
        }

        parseMessage(messageElement) {
            try {
                if (!this.isActualMessage(messageElement)) {
                    return null;
                }
                
                const timestampElement = messageElement.querySelector('[data-ts]');
                if (!timestampElement) {
                    return null;
                }
                
                const timestamp = timestampElement.getAttribute('data-ts');
                if (!timestamp) {
                    return null;
                }
                
                if (this.messageIds.has(timestamp)) {
                    return null;
                }

                let author = 'Unknown';
                const senderElement = messageElement.querySelector('.c-message__sender') ||
                                     messageElement.querySelector('[data-qa="message_sender_name"]') ||
                                     messageElement.querySelector('.c-message__sender_link');
                if (senderElement) {
                    author = senderElement.textContent.trim();
                }

                let text = '';
                const messageBlocks = messageElement.querySelector('.c-message_kit__blocks');
                if (messageBlocks) {
                    text = messageBlocks.textContent.trim();
                }
                
                const timeText = timestampElement.textContent;
                if (text.includes(timeText)) {
                    text = text.replace(timeText, '').trim();
                }
                if (text.startsWith(author)) {
                    text = text.substring(author.length).trim();
                }

                const reactions = [];
                const reactionElements = messageElement.querySelectorAll('[data-qa*="reaction"]');
                reactionElements.forEach(reaction => {
                    const emojiText = reaction.textContent;
                    const countMatch = emojiText.match(/\d+/);
                    const count = countMatch ? parseInt(countMatch[0]) : 1;
                    const emoji = reaction.querySelector('[data-stringify-emoji]')?.textContent || 
                                 emojiText.match(/:\w+:/)?.[0] ||
                                 emojiText.charAt(0);
                    if (emoji && emoji !== ' ') {
                        reactions.push({ emoji, count });
                    }
                });

                let threadInfo = { hasThread: false, replyCount: 0 };
                const threadButton = messageElement.querySelector('[data-qa*="thread"]');
                if (threadButton) {
                    const replyCountMatch = threadButton.textContent.match(/\d+/);
                    threadInfo = {
                        hasThread: true,
                        replyCount: replyCountMatch ? parseInt(replyCountMatch[0]) : 0
                    };
                }

                const isEdited = messageElement.textContent.includes('(edited)');
                const formattedTime = this.formatTimestamp(timestamp);

                const message = {
                    id: timestamp,
                    timestamp: formattedTime.unix,
                    datetime: formattedTime.full,
                    date: formattedTime.date,
                    time: formattedTime.time,
                    author: author,
                    text: text,
                    reactions: reactions,
                    threadInfo: threadInfo,
                    isEdited: isEdited
                };

                this.messageIds.add(timestamp);
                return message;

            } catch (error) {
                console.warn('⚠️  Error parsing message:', error);
                return null;
            }
        }

        collectVisibleMessages() {
            const messagePane = document.querySelector('.p-message_pane');
            if (!messagePane) {
                console.warn('⚠️  Message pane not found');
                return 0;
            }

            const items = messagePane.querySelectorAll('[data-qa="virtual-list-item"]');
            let newMessages = 0;
            items.forEach(item => {
                const message = this.parseMessage(item);
                if (message) {
                    this.messages.push(message);
                    newMessages++;
                }
            });
            return newMessages;
        }

        async scrollToTop() {
            if (!this.scrollContainer) return false;
            const previousScrollHeight = this.scrollContainer.scrollHeight;
            this.scrollContainer.scrollTop = 0;
            await new Promise(resolve => setTimeout(resolve, 3000));
            const newScrollHeight = this.scrollContainer.scrollHeight;
            return newScrollHeight > previousScrollHeight;
        }

        async scrape(maxScrolls = 100) {
            console.log('\n📊 Starting message collection...');
            console.log(`⚙️  Max scroll attempts: ${maxScrolls}`);
            console.log(`⏱️  Delay: 3 seconds between scrolls\n`);

            let scrollCount = 0;
            let consecutiveNoNewMessages = 0;
            let lastMessageCount = 0;

            while (scrollCount < maxScrolls && consecutiveNoNewMessages < 5) {
                const newMessages = this.collectVisibleMessages();
                const totalMessages = this.messages.length;
                const actualNew = totalMessages - lastMessageCount;
                
                console.log(`📝 Scroll ${scrollCount + 1}/${maxScrolls}: +${actualNew} new (Total: ${totalMessages})`);

                if (actualNew === 0) {
                    consecutiveNoNewMessages++;
                    console.log(`   ⚠️  No new messages (${consecutiveNoNewMessages}/5 strikes)`);
                } else {
                    consecutiveNoNewMessages = 0;
                }

                lastMessageCount = totalMessages;

                if (consecutiveNoNewMessages >= 5) {
                    console.log('\n✅ Reached the beginning (no new messages for 5 scrolls)');
                    break;
                }

                scrollCount++;
                if (scrollCount < maxScrolls) {
                    console.log(`   ⬆️  Scrolling up...`);
                    await this.scrollToTop();
                }
                
                if (scrollCount % 10 === 0) {
                    console.log(`\n📈 Progress: ${scrollCount} scrolls, ${totalMessages} messages\n`);
                }
            }

            console.log('\n🔄 Final collection pass...');
            this.collectVisibleMessages();
            console.log('\n✨ Scraping complete!');
            console.log(`📊 Total messages collected: ${this.messages.length}`);
            return this.getResults();
        }

        getResults() {
            this.messages.sort((a, b) => {
                const tsA = parseFloat(a.timestamp) || 0;
                const tsB = parseFloat(b.timestamp) || 0;
                return tsA - tsB;
            });
            
            let dateRange = 'N/A';
            if (this.messages.length > 0) {
                const firstMsg = this.messages[0];
                const lastMsg = this.messages[this.messages.length - 1];
                dateRange = `${firstMsg.date} - ${lastMsg.date}`;
            }
            
            return {
                metadata: {
                    ...this.channelInfo,
                    totalMessages: this.messages.length,
                    dateRange: dateRange,
                    scrapedAt: new Date().toISOString()
                },
                messages: this.messages
            };
        }

        downloadResults() {
            const results = this.getResults();
            const dataStr = JSON.stringify(results, null, 2);
            const dataBlob = new Blob([dataStr], { type: 'application/json' });
            const url = URL.createObjectURL(dataBlob);
            const link = document.createElement('a');
            link.href = url;
            const safeName = this.channelInfo.name.replace(/[^a-z0-9]/gi, '_').toLowerCase();
            const filename = `slack_${safeName}_${Date.now()}.json`;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            URL.revokeObjectURL(url);
            console.log(`💾 Downloaded: ${filename}`);
        }
    }

    window.scrapeSlackMessages = async function(maxScrolls = 100) {
        try {
            const scraper = new SlackScraperImproved();
            await scraper.init();
            await scraper.scrape(maxScrolls);
            scraper.downloadResults();
        } catch (error) {
            console.error('❌ Error during scraping:', error);
            throw error;
        }
    };

    console.log('✅ Slack Scraper loaded!');
    console.log('📝 Usage: await scrapeSlackMessages()');
    console.log('💡 For huge chats: await scrapeSlackMessages(200)');
})();