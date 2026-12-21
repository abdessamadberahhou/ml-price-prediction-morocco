// Package fetch provides a polite HTTP Client for scraping.
package fetch

import (
	"fmt"
	"io"
	"log"
	"math/rand"
	"net/http"
	"time"
)

var userAgents = []string{
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
	"Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0",
	"Mozilla/5.0 (Macintosh; Intel Mac OS X 14_4) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4.1 Safari/605.1.15",
	"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
}

// Client is a polite HTTP Client: it waits a random delay before each request
// and retries server errors with exponential backoff.
type Client struct {
	http     *http.Client
	minDelay time.Duration
	maxDelay time.Duration
	retries  int
}

func New(minDelay, maxDelay time.Duration) *Client {
	if maxDelay <= minDelay {
		maxDelay = minDelay + time.Millisecond
	}
	return &Client{
		http:     &http.Client{Timeout: 60 * time.Second},
		minDelay: minDelay,
		maxDelay: maxDelay,
		retries:  3,
	}
}

// Get returns the body of url. A 4xx answer is returned as an error at once;
// 5xx answers and network errors are retried.
func (c *Client) Get(url string) (string, error) {
	time.Sleep(c.minDelay + time.Duration(rand.Int63n(int64(c.maxDelay-c.minDelay))))

	var lastErr error
	for attempt := 0; attempt <= c.retries; attempt++ {
		if attempt > 0 {
			time.Sleep(time.Duration(1<<attempt) * time.Second)
		}
		req, err := http.NewRequest(http.MethodGet, url, nil)
		if err != nil {
			return "", err
		}
		req.Header.Set("User-Agent", userAgents[rand.Intn(len(userAgents))])
		req.Header.Set("Accept", "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8")
		req.Header.Set("Accept-Language", "fr-FR,fr;q=0.9,en;q=0.7")
		// Accept-Encoding is left to Go's transport, which then decompresses for us.

		resp, err := c.http.Do(req)
		if err != nil {
			lastErr = err
			continue
		}
		body, err := io.ReadAll(resp.Body)
		resp.Body.Close()
		if err != nil {
			lastErr = err
			continue
		}
		switch {
		case resp.StatusCode >= 500:
			lastErr = fmt.Errorf("HTTP %d for %s", resp.StatusCode, url)
			log.Print(lastErr)
			continue
		case resp.StatusCode >= 400:
			return "", fmt.Errorf("HTTP %d for %s", resp.StatusCode, url)
		}
		return string(body), nil
	}
	return "", lastErr
}
