import { TestBed } from '@angular/core/testing';
import { DomSanitizer } from '@angular/platform-browser';
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { sanitizeHtml, sanitizeMarkdown, sanitizeUrl, sanitizeApiResponse } from './sanitization.util';

/**
 * Sanitized HTML can't run anything, read as the browser reads it: no element that runs or loads code, no event
 * handler attribute, no attribute value starting javascript:. Text that only mentions them is inert, so the string
 * isn't searched (a leading "<?" opens a bogus comment that swallows a <style> tag, leaving its CSS as plain text).
 */
function expectInert(html: string): void {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  expect(doc.querySelector('script, iframe, object, embed, style, link, meta, base')).toBeNull();
  for (const element of Array.from(doc.body.querySelectorAll('*'))) {
    for (const attribute of Array.from(element.attributes)) {
      expect(attribute.name).not.toMatch(/^on/i);
      expect(attribute.value.trim()).not.toMatch(/^javascript:/i);
    }
  }
}

describe('Sanitization Utilities - Property Tests', () => {
  let sanitizer: DomSanitizer;

  beforeEach(() => {
    TestBed.configureTestingModule({});
    sanitizer = TestBed.inject(DomSanitizer);
  });

  describe('Property 22: XSS Input Sanitization', () => {
    it('should remove or neutralize script tags and event handlers', () => {
      fc.assert(
        fc.property(
          fc.string(),
          fc.oneof(
            fc.constant('<script>alert("XSS")</script>'),
            fc.constant('<script>document.cookie</script>'),
            fc.constant('<img src=x onerror="alert(1)">'),
            fc.constant('<svg onload="alert(1)">'),
            fc.constant('<iframe src="javascript:alert(1)">'),
            fc.constant('<body onload="alert(1)">'),
            fc.constant('<input onfocus="alert(1)" autofocus>'),
            fc.constant('<select onfocus="alert(1)" autofocus>'),
            fc.constant('<textarea onfocus="alert(1)" autofocus>'),
            fc.constant('<a href="javascript:alert(1)">click</a>'),
            fc.constant('<form action="javascript:alert(1)">'),
            fc.constant('<button onclick="alert(1)">click</button>'),
            fc.constant('<div onmouseover="alert(1)">hover</div>'),
            fc.constant('<style>body{background:url("javascript:alert(1)")}</style>'),
            fc.constant('<link rel="stylesheet" href="javascript:alert(1)">'),
            fc.constant('<object data="javascript:alert(1)">'),
            fc.constant('<embed src="javascript:alert(1)">'),
            fc.constant('<meta http-equiv="refresh" content="0;url=javascript:alert(1)">'),
            fc.constant('<base href="javascript:alert(1)//">'),
          ),
          (safeContent, maliciousContent) => {
            // Arrange: Create input with malicious content
            const input = `${safeContent}${maliciousContent}`;

            // Act: Sanitize the input
            const sanitized = sanitizeHtml(input, sanitizer);

            // Assert: Angular's sanitizer drops script, iframe, object, embed and style, event handlers, and gives
            // javascript: URLs an "unsafe:" prefix, so nothing in the output runs
            expectInert(sanitized);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should sanitize markdown content with embedded HTML/scripts', () => {
      fc.assert(
        fc.property(
          fc.string(),
          fc.oneof(
            fc.constant('<script>alert("XSS")</script>'),
            fc.constant('[link](javascript:alert(1))'),
            fc.constant('![image](javascript:alert(1))'),
            fc.constant('<img src=x onerror="alert(1)">'),
            fc.constant('<a href="javascript:void(0)" onclick="alert(1)">click</a>'),
          ),
          (markdownContent, maliciousContent) => {
            // Arrange: Create markdown with malicious content
            const input = `${markdownContent}\n\n${maliciousContent}`;

            // Act: Sanitize the markdown
            const sanitized = sanitizeMarkdown(input, sanitizer);

            // Assert: nothing in the output runs (markdown links stay text until rendered)
            expectInert(sanitized);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should neutralize javascript URLs', () => {
      fc.assert(
        fc.property(fc.oneof(fc.constant('javascript:alert(1)'), fc.constant('javascript:void(0)')), (maliciousUrl) => {
          // Act: Sanitize the URL
          const sanitized = sanitizeUrl(maliciousUrl, sanitizer);

          // Assert: javascript: URLs should be neutralized with "unsafe:" prefix
          const hasJavascript = sanitized.toLowerCase().includes('javascript:');

          if (hasJavascript) {
            // If javascript: is present, it should be prefixed with unsafe:
            expect(sanitized).toMatch(/unsafe:javascript:/i);
          }
        }),
        { numRuns: 100 },
      );
    });

    it.skip('should remove dangerous style patterns - KNOWN LIMITATION', () => {
      // Angular's sanitizer does not provide adequate CSS sanitization.
      // Never allow user-provided CSS; use CSP to restrict inline styles.
    });

    it('should sanitize specified fields in API responses', () => {
      fc.assert(
        fc.property(
          fc.record({
            id: fc.string(),
            title: fc.string(),
            content: fc.oneof(
              fc.string(),
              fc.constant('<script>alert("XSS")</script>'),
              fc.constant('<img src=x onerror="alert(1)">'),
            ),
            description: fc.oneof(fc.string(), fc.constant('<script>document.cookie</script>')),
            safeField: fc.string(),
          }),
          (apiResponse) => {
            // Act: Sanitize API response
            const sanitized = sanitizeApiResponse(apiResponse, sanitizer, ['content', 'description']);

            // Assert: Specified fields should be sanitized
            if (typeof sanitized.content === 'string') expectInert(sanitized.content);
            if (typeof sanitized.description === 'string') expectInert(sanitized.description);

            // Assert: Non-specified fields should remain unchanged
            expect(sanitized.id).toBe(apiResponse.id);
            expect(sanitized.title).toBe(apiResponse.title);
            expect(sanitized.safeField).toBe(apiResponse.safeField);
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should handle empty/null inputs safely', () => {
      fc.assert(
        fc.property(
          fc.oneof(fc.constant(''), fc.constant(null as any), fc.constant(undefined as any)),
          (emptyInput) => {
            // Act & Assert: Should not throw and return empty string
            expect(() => sanitizeHtml(emptyInput, sanitizer)).not.toThrow();
            expect(sanitizeHtml(emptyInput, sanitizer)).toBe('');

            expect(() => sanitizeMarkdown(emptyInput, sanitizer)).not.toThrow();
            expect(sanitizeMarkdown(emptyInput, sanitizer)).toBe('');

            expect(() => sanitizeUrl(emptyInput, sanitizer)).not.toThrow();
            expect(sanitizeUrl(emptyInput, sanitizer)).toBe('');
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should preserve safe HTML content structure', () => {
      fc.assert(
        fc.property(
          fc.oneof(
            fc.constant('<p>Hello World</p>'),
            fc.constant('<div><strong>Bold</strong> text</div>'),
            fc.constant('<ul><li>Item 1</li><li>Item 2</li></ul>'),
            fc.constant('<a href="https://example.com">Link</a>'),
            fc.constant('<img src="https://example.com/image.jpg" alt="Image">'),
          ),
          (safeHtml) => {
            // Act: Sanitize safe HTML
            const sanitized = sanitizeHtml(safeHtml, sanitizer);

            // Assert: Should contain the main content (may have normalization)
            // We check for key elements rather than exact match
            if (safeHtml.includes('<p>')) {
              expect(sanitized).toContain('Hello World');
            }
            if (safeHtml.includes('<strong>')) {
              expect(sanitized).toContain('Bold');
            }
            if (safeHtml.includes('<li>')) {
              expect(sanitized).toContain('Item 1');
              expect(sanitized).toContain('Item 2');
            }
          },
        ),
        { numRuns: 100 },
      );
    });

    it('should sanitize nested malicious content', () => {
      fc.assert(
        fc.property(
          fc.oneof(
            fc.constant('<div><script>alert(1)</script></div>'),
            fc.constant('<p>Text <img src=x onerror="alert(1)"> more text</p>'),
            fc.constant('<ul><li onclick="alert(1)">Item</li></ul>'),
            fc.constant('<div><div><div><script>alert(1)</script></div></div></div>'),
          ),
          (nestedMalicious) => {
            // Act: Sanitize nested content
            const sanitized = sanitizeHtml(nestedMalicious, sanitizer);

            // Assert: Should not contain any script tags or event handlers
            expect(sanitized).not.toMatch(/<script[^>]*>/i);
            expect(sanitized).not.toMatch(/on\w+\s*=/i);
          },
        ),
        { numRuns: 100 },
      );
    });
  });
});
