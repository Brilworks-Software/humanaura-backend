/**
 * Web Scraper Module
 * Extracts structured data from web pages
 */
class WebScraper {
  constructor(page) {
    this.page = page;
  }

  /**
   * Waits for YouTube content to load
   * @returns {Promise<void>}
   */
  async waitForYouTubeContent() {
    if (!this.page) throw new Error('Page not available');
    
    const url = this.page.url();
    if (!url.includes('youtube.com')) {
      return; // Not YouTube, skip special waiting
    }
    
    try {
      // Wait for YouTube's main content container
      await this.page.waitForSelector('ytd-item-section-renderer, ytd-video-renderer, ytd-channel-renderer', { 
        timeout: 10000 
      }).catch(() => {
        // If specific selectors don't appear, wait a bit more
        console.log('Waiting for YouTube content to load...');
      });
      
      // Scroll down to trigger lazy loading
      await this.page.evaluate(() => {
        window.scrollTo(0, 500);
      });
      await this.page.waitForTimeout(1000);
      
      // Scroll back up
      await this.page.evaluate(() => {
        window.scrollTo(0, 0);
      });
      await this.page.waitForTimeout(500);
      
      // Additional wait for dynamic content
      await this.page.waitForTimeout(1500);
    } catch (error) {
      console.warn('YouTube content wait warning:', error.message);
    }
  }

  /**
   * Scrapes data from the current page based on a schema
   * @param {Object} schema - Schema defining what to scrape
   * @returns {Promise<Object>} Scraped data
   */
  async scrape(schema) {
    if (!this.page) throw new Error('Page not available');

    try {
      // Wait for YouTube content if needed
      if (schema.channels) {
        await this.waitForYouTubeContent();
      }
      
      const scrapedData = await this.page.evaluate((scrapeSchema) => {
        const result = {};

        // Scrape based on schema
        if (scrapeSchema.products) {
          result.products = [];
          
          // Detect if we're on Amazon
          const isAmazon = window.location.hostname.includes('amazon');
          
          let productSelectors = scrapeSchema.products.selector || 'article, .product, [data-product]';
          
          // Use Amazon-specific selectors if on Amazon
          if (isAmazon) {
            productSelectors = [
              'div[data-component-type="s-search-result"]', // Main search results
              'div.s-result-item[data-asin]', // Search result items
              '.s-card-container', // Card containers
              'div[data-cel-widget*="search_result"]', // Widget-based results
              '.sg-col-inner .s-result-item' // Grid layout results
            ].join(', ');
          }
          
          const products = document.querySelectorAll(productSelectors);
          
          products.forEach((product, idx) => {
            if (idx >= (scrapeSchema.products.limit || 20)) return;
            
            const productData = {};
            
            // Amazon-specific extraction
            if (isAmazon) {
              // Extract title
              const titleSelectors = [
                'h2 a span',
                'h2 span',
                '.s-title-instructions-style span',
                'h2.s-line-clamp-2',
                '[data-cy="title-recipe"] h2'
              ];
              
              for (const sel of titleSelectors) {
                const titleEl = product.querySelector(sel);
                if (titleEl && titleEl.innerText?.trim()) {
                  productData.title = titleEl.innerText.trim();
                  break;
                }
              }
              
              // Extract price
              const priceSelectors = [
                '.a-price .a-offscreen',
                '.a-price-whole',
                'span.a-price span[aria-hidden="true"]',
                '.a-price span:not(.a-price-symbol)',
                'span[data-a-color="price"]'
              ];
              
              for (const sel of priceSelectors) {
                const priceEl = product.querySelector(sel);
                if (priceEl && priceEl.innerText?.trim()) {
                  let priceText = priceEl.innerText.trim();
                  // Clean up price text
                  if (priceText && (priceText.includes('$') || priceText.match(/[\d,]+/))) {
                    productData.price = priceText;
                    break;
                  }
                }
              }
              
              // If no price found, try getting from aria-label
              if (!productData.price) {
                const priceContainer = product.querySelector('.a-price');
                if (priceContainer) {
                  const ariaLabel = priceContainer.getAttribute('aria-label');
                  if (ariaLabel) {
                    productData.price = ariaLabel;
                  }
                }
              }
              
              // Extract rating
              const ratingSelectors = [
                '.a-icon-alt',
                'span[aria-label*="out of"]',
                '.a-star-small .a-icon-alt'
              ];
              
              for (const sel of ratingSelectors) {
                const ratingEl = product.querySelector(sel);
                if (ratingEl) {
                  const ratingText = ratingEl.innerText?.trim() || ratingEl.getAttribute('aria-label') || '';
                  if (ratingText && ratingText.includes('out of')) {
                    productData.rating = ratingText;
                    break;
                  }
                }
              }
              
              // Extract link
              const linkSelectors = [
                'h2 a',
                '.s-title-instructions-style a',
                'a.s-link-style'
              ];
              
              for (const sel of linkSelectors) {
                const linkEl = product.querySelector(sel);
                if (linkEl) {
                  const href = linkEl.getAttribute('href');
                  if (href) {
                    productData.link = href.startsWith('http') ? href : 'https://www.amazon.com' + href;
                    break;
                  }
                }
              }
              
              // Extract ASIN (Amazon product ID)
              const asin = product.getAttribute('data-asin');
              if (asin) {
                productData.asin = asin;
              }
              
              // Extract image
              const imgEl = product.querySelector('img.s-image, img[data-image-latency]');
              if (imgEl) {
                const imgSrc = imgEl.getAttribute('src') || imgEl.getAttribute('data-src');
                if (imgSrc) {
                  productData.image = imgSrc;
                }
              }
            } else {
              // Generic product extraction (non-Amazon)
              if (scrapeSchema.products.fields) {
                scrapeSchema.products.fields.forEach(field => {
                  const element = product.querySelector(field.selector);
                  if (element) {
                    productData[field.name] = field.type === 'text' 
                      ? element.innerText?.trim()
                      : element.getAttribute(field.attribute || 'href');
                  }
                });
              }
            }
            
            // Only add if we have meaningful data
            if (Object.keys(productData).length > 0 && (productData.title || productData.price)) {
              result.products.push(productData);
            }
          });
        }

        if (scrapeSchema.table) {
          result.table = [];
          const table = document.querySelector(scrapeSchema.table.selector || 'table');
          if (table) {
            const rows = table.querySelectorAll('tr');
            rows.forEach((row, rowIdx) => {
              if (rowIdx === 0 && scrapeSchema.table.skipHeader) return;
              
              const cells = row.querySelectorAll('td, th');
              const rowData = {};
              cells.forEach((cell, cellIdx) => {
                const header = scrapeSchema.table.headers?.[cellIdx] || `column_${cellIdx}`;
                rowData[header] = cell.innerText?.trim();
              });
              if (Object.keys(rowData).length > 0) {
                result.table.push(rowData);
              }
            });
          }
        }

        if (scrapeSchema.list) {
          result.list = [];
          const items = document.querySelectorAll(scrapeSchema.list.selector || 'li, .item');
          items.forEach((item, idx) => {
            if (idx >= (scrapeSchema.list.limit || 20)) return;
            const text = item.innerText?.trim();
            if (text) {
              result.list.push(text);
            }
          });
        }

        if (scrapeSchema.text) {
          const element = document.querySelector(scrapeSchema.text.selector || 'body');
          if (element) {
            result.text = element.innerText?.trim();
          }
        }

        if (scrapeSchema.links) {
          result.links = [];
          const links = document.querySelectorAll(scrapeSchema.links.selector || 'a[href]');
          links.forEach((link, idx) => {
            if (idx >= (scrapeSchema.links.limit || 50)) return;
            const href = link.getAttribute('href');
            const text = link.innerText?.trim();
            if (href) {
              result.links.push({ text, url: href });
            }
          });
        }

        if (scrapeSchema.channels) {
          // YouTube channel scraping - improved with better selectors
          result.channels = [];
          
          // Try multiple selector strategies for YouTube
          const selectors = [
            'ytd-channel-renderer', // Channel results page
            'ytd-video-renderer', // Video results (has channel info)
            'ytd-search-result-renderer', // Search results
            'ytd-item-section-renderer ytd-video-renderer', // Nested in sections
            'ytd-item-section-renderer ytd-channel-renderer', // Nested channels
            '[class*="channel-renderer"]',
            'ytd-grid-video-renderer' // Grid layout
          ];
          
          let allChannels = [];
          selectors.forEach(sel => {
            try {
              const elements = document.querySelectorAll(sel);
              elements.forEach(el => allChannels.push(el));
            } catch (e) {
              // Ignore selector errors
            }
          });
          
          // Remove duplicates
          const uniqueChannels = Array.from(new Set(allChannels));
          
          // If no channels found, try to extract from any visible text
          if (uniqueChannels.length === 0) {
            // Fallback: try to find channel links in the page
            const allLinks = document.querySelectorAll('a[href*="/channel/"], a[href*="/@"]');
            allLinks.forEach((link, idx) => {
              if (idx >= (scrapeSchema.channels.limit || 20)) return;
              
              const href = link.getAttribute('href') || '';
              const name = link.innerText?.trim() || link.textContent?.trim() || '';
              
              if (name && name.length > 0 && (href.includes('/channel/') || href.includes('/@'))) {
                result.channels.push({
                  name: name,
                  url: href.startsWith('http') ? href : 'https://www.youtube.com' + href
                });
              }
            });
            
            return result; // Return early if using fallback
          }
          
          uniqueChannels.forEach((channel, idx) => {
            if (idx >= (scrapeSchema.channels.limit || 20)) return;
            
            const channelData = {};
            
            // Extract channel name - try multiple selectors (improved order)
            const nameSelectors = [
              'ytd-channel-name a',
              'ytd-channel-name #text',
              '#channel-name a',
              '#channel-name',
              'a[href*="/channel/"]',
              'a[href*="/@"]',
              '#text-container a',
              '.ytd-channel-name a',
              '[class*="channel-name"] a',
              'ytd-video-renderer #channel-name a',
              'ytd-video-renderer ytd-channel-name a',
              'ytd-video-meta-block #channel-name a',
              'ytd-video-meta-block a[href*="/channel/"]',
              'ytd-video-meta-block a[href*="/@"]'
            ];
            
            for (const nameSel of nameSelectors) {
              try {
                const nameElement = channel.querySelector(nameSel);
                if (nameElement) {
                  const name = nameElement.innerText?.trim() || 
                              nameElement.textContent?.trim() || 
                              nameElement.getAttribute('title') || 
                              nameElement.getAttribute('aria-label') || '';
                  
                  if (name && name.length > 0 && name.length < 200) { // Reasonable length
                    channelData.name = name;
                    const href = nameElement.getAttribute('href') || '';
                    channelData.url = href && !href.startsWith('http') 
                      ? 'https://www.youtube.com' + href 
                      : href;
                    break;
                  }
                }
              } catch (e) {
                // Continue to next selector
              }
            }
            
            // If still no name, try to get from parent or sibling elements
            if (!channelData.name) {
              try {
                // Try getting from metadata line
                const metaLine = channel.querySelector('#metadata-line, ytd-video-meta-block');
                if (metaLine) {
                  const links = metaLine.querySelectorAll('a[href*="/channel/"], a[href*="/@"]');
                  if (links.length > 0) {
                    const link = links[0];
                    const name = link.innerText?.trim() || link.textContent?.trim() || '';
                    if (name && name.length > 0) {
                      channelData.name = name;
                      const href = link.getAttribute('href') || '';
                      channelData.url = href && !href.startsWith('http') 
                        ? 'https://www.youtube.com' + href 
                        : href;
                    }
                  }
                }
              } catch (e) {}
            }
            
            // Extract subscriber count - try multiple selectors
            const subSelectors = [
              '#subscribers',
              'ytd-channel-renderer #subscribers',
              '[id*="subscriber"]',
              '[class*="subscriber"]',
              '.subscriber-count',
              'ytd-channel-renderer #metadata-line span',
              '#metadata-line span:contains("subscriber")',
              'ytd-video-meta-block #metadata-line span'
            ];
            
            for (const subSel of subSelectors) {
              try {
                const subElement = channel.querySelector(subSel);
                if (subElement) {
                  const subText = subElement.innerText?.trim() || subElement.textContent?.trim() || '';
                  // Check if it looks like subscriber count
                  if (subText && (
                    subText.toLowerCase().includes('subscriber') || 
                    subText.includes('K') || 
                    subText.includes('M') ||
                    subText.match(/[\d,]+/)
                  )) {
                    channelData.subscribers = subText;
                    break;
                  }
                }
              } catch (e) {
                // Continue to next selector
              }
            }
            
            // Try to extract from metadata line text
            if (!channelData.subscribers) {
              try {
                const metaLine = channel.querySelector('#metadata-line, ytd-video-meta-block');
                if (metaLine) {
                  const metaText = metaLine.innerText || metaLine.textContent || '';
                  const subMatch = metaText.match(/([\d.,]+[KM]?)\s*subscriber/i);
                  if (subMatch) {
                    channelData.subscribers = subMatch[1] + ' subscribers';
                  }
                }
              } catch (e) {}
            }
            
            // Extract view count - try multiple selectors
            const viewSelectors = [
              'ytd-video-meta-block #metadata-line span',
              'ytd-video-renderer #metadata-line span',
              '#metadata-line span',
              '[class*="view"]',
              '[id*="view"]',
              '.view-count',
              'ytd-video-meta-block span'
            ];
            
            for (const viewSel of viewSelectors) {
              try {
                const viewElements = channel.querySelectorAll(viewSel);
                // Check all matching elements
                for (const viewElement of viewElements) {
                  const viewText = viewElement.innerText?.trim() || viewElement.textContent?.trim() || '';
                  // Check if it looks like view count
                  if (viewText && (
                    viewText.toLowerCase().includes('view') || 
                    viewText.includes('K') || 
                    viewText.includes('M') ||
                    (viewText.match(/[\d,]+/) && !viewText.toLowerCase().includes('subscriber'))
                  )) {
                    channelData.views = viewText;
                    break;
                  }
                }
                if (channelData.views) break;
              } catch (e) {
                // Continue to next selector
              }
            }
            
            // Try to extract from metadata line text
            if (!channelData.views) {
              try {
                const metaLine = channel.querySelector('#metadata-line, ytd-video-meta-block');
                if (metaLine) {
                  const metaText = metaLine.innerText || metaLine.textContent || '';
                  const viewMatch = metaText.match(/([\d.,]+[KM]?)\s*view/i);
                  if (viewMatch) {
                    channelData.views = viewMatch[1] + ' views';
                  }
                }
              } catch (e) {}
            }
            
            // Extract video title if available
            const titleElement = channel.querySelector('#video-title, ytd-video-renderer #video-title, a[id="video-title"]');
            if (titleElement) {
              channelData.videoTitle = titleElement.innerText?.trim() || titleElement.textContent?.trim() || '';
            }
            
            if (channelData.name && channelData.name.length > 0) {
              result.channels.push(channelData);
            }
          });
          
          // If still no channels found, provide helpful fallback
          if (result.channels.length === 0) {
            // Try one more fallback - extract from page text
            const pageText = document.body.innerText || document.body.textContent || '';
            const channelMatches = pageText.match(/(@[\w-]+|channel\/[\w-]+)/gi);
            if (channelMatches && channelMatches.length > 0) {
              const uniqueChannels = [...new Set(channelMatches)].slice(0, 20);
              uniqueChannels.forEach((match) => {
                result.channels.push({
                  name: match.replace('@', '').replace('channel/', ''),
                  url: match.startsWith('@') 
                    ? `https://www.youtube.com/${match}`
                    : `https://www.youtube.com/channel/${match.replace('channel/', '')}`
                });
              });
            }
          }
        }

        if (scrapeSchema.images) {
          result.images = [];
          const images = document.querySelectorAll(scrapeSchema.images.selector || 'img[src]');
          images.forEach((img, idx) => {
            if (idx >= (scrapeSchema.images.limit || 20)) return;
            const src = img.getAttribute('src');
            const alt = img.getAttribute('alt') || '';
            if (src) {
              result.images.push({ src, alt });
            }
          });
        }

        // Generic field extraction
        if (scrapeSchema.fields) {
          result.fields = {};
          scrapeSchema.fields.forEach(field => {
            const element = document.querySelector(field.selector);
            if (element) {
              result.fields[field.name] = field.type === 'text'
                ? element.innerText?.trim()
                : element.getAttribute(field.attribute || 'value');
            }
          });
        }

        return result;
      }, schema);

      // Check if scraping was successful
      if (schema.channels && (!scrapedData.channels || scrapedData.channels.length === 0)) {
        // Try alternative approach - use page text extraction
        try {
          const pageText = await this.page.evaluate(() => {
            return document.body.innerText || document.body.textContent || '';
          });
          
          // Extract channel names from text using regex
          const channelPattern = /(@[\w-]+|youtube\.com\/channel\/[\w-]+|youtube\.com\/@[\w-]+)/gi;
          const matches = pageText.match(channelPattern);
          
          if (matches && matches.length > 0) {
            const uniqueChannels = [...new Set(matches)].slice(0, 20);
            scrapedData.channels = uniqueChannels.map(match => {
              const cleanMatch = match.replace('youtube.com/', '').replace('channel/', '').replace('@', '');
              return {
                name: cleanMatch,
                url: match.includes('youtube.com') ? `https://www.${match}` : `https://www.youtube.com/@${cleanMatch}`
              };
            });
          }
        } catch (e) {
          console.warn('Fallback channel extraction failed:', e.message);
        }
      }
      
      return scrapedData;
    } catch (error) {
      console.error('Scraping error:', error);
      return { error: error.message, details: 'The page may not contain the expected data structure or content may be loading dynamically.' };
    }
  }

  /**
   * Scrapes all visible text from the page
   * @returns {Promise<string>} All page text
   */
  async scrapeAllText() {
    if (!this.page) throw new Error('Page not available');

    try {
      const text = await this.page.evaluate(() => {
        // Remove script and style elements (but don't mutate DOM)
        const bodyClone = document.body.cloneNode(true);
        const scripts = bodyClone.querySelectorAll('script, style, noscript');
        scripts.forEach(el => el.remove());
        return bodyClone.innerText || bodyClone.textContent || '';
      });
      return text.trim();
    } catch (error) {
      return '';
    }
  }

  /**
   * Scrapes structured data from a list/table
   * @param {string} selector - CSS selector for items
   * @param {Object} fieldMap - Map of field names to selectors
   * @returns {Promise<Array>} Array of scraped objects
   */
  async scrapeList(selector, fieldMap) {
    if (!this.page) throw new Error('Page not available');

    try {
      const data = await this.page.evaluate((sel, fields) => {
        const items = document.querySelectorAll(sel);
        const results = [];

        items.forEach((item, idx) => {
          if (idx >= 50) return; // Limit to 50 items
          
          const itemData = {};
          Object.entries(fields).forEach(([fieldName, fieldSelector]) => {
            const element = item.querySelector(fieldSelector);
            if (element) {
              itemData[fieldName] = element.innerText?.trim() || element.getAttribute('href') || '';
            }
          });
          
          if (Object.keys(itemData).length > 0) {
            results.push(itemData);
          }
        });

        return results;
      }, selector, fieldMap);

      return data;
    } catch (error) {
      return [];
    }
  }

  /**
   * Exports scraped data to JSON file
   * @param {Object} data - Data to export
   * @param {string} filename - Output filename
   * @returns {Promise<string>} File path
   */
  async exportToJSON(data, filename = `scraped_data_${Date.now()}.json`) {
    const { writeFileSync } = await import('fs');
    const { join } = await import('path');
    
    const filePath = join(process.cwd(), filename);
    writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
    return filePath;
  }
}

export default WebScraper;

