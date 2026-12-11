package web

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"
	"testing/fstest"
)

func TestNewHandler(t *testing.T) {
	files := fstest.MapFS{
		"index.html":      {Data: []byte("home")},
		"json/index.html": {Data: []byte("json tool")},
		"assets/app.js":   {Data: []byte("console.log('ok')")},
		".hidden":         {Data: []byte("secret")},
	}
	handler := NewHandler(files)

	tests := []struct {
		name     string
		path     string
		status   int
		body     string
		location string
		cache    string
		nosniff  string
	}{
		{name: "root redirects", path: "/", status: http.StatusTemporaryRedirect, location: "/tools/"},
		{name: "home", path: "/tools/", status: http.StatusOK, body: "home", cache: "no-cache", nosniff: "nosniff"},
		{name: "route entry", path: "/tools/json", status: http.StatusOK, body: "json tool"},
		{name: "route with slash", path: "/tools/json/", status: http.StatusOK, body: "json tool"},
		{name: "asset", path: "/tools/assets/app.js", status: http.StatusOK, body: "console.log('ok')"},
		{name: "no directory listing", path: "/tools/assets/", status: http.StatusNotFound},
		{name: "unknown route", path: "/tools/missing", status: http.StatusNotFound},
		{name: "missing asset", path: "/tools/assets/missing.js", status: http.StatusNotFound},
		{name: "hidden file", path: "/tools/.hidden", status: http.StatusNotFound},
		{name: "outside base path", path: "/elsewhere/", status: http.StatusNotFound},
	}

	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			response := httptest.NewRecorder()
			request := httptest.NewRequest(http.MethodGet, test.path, nil)
			handler.ServeHTTP(response, request)
			if response.Code != test.status {
				t.Fatalf("status = %d, want %d", response.Code, test.status)
			}
			if test.location != "" && response.Header().Get("Location") != test.location {
				t.Errorf("Location = %q, want %q", response.Header().Get("Location"), test.location)
			}
			if test.body != "" && !strings.Contains(response.Body.String(), test.body) {
				t.Errorf("body %q does not contain %q", response.Body.String(), test.body)
			}
			if test.cache != "" && response.Header().Get("Cache-Control") != test.cache {
				t.Errorf("Cache-Control = %q, want %q", response.Header().Get("Cache-Control"), test.cache)
			}
			if test.nosniff != "" && response.Header().Get("X-Content-Type-Options") != test.nosniff {
				t.Errorf("X-Content-Type-Options = %q, want %q", response.Header().Get("X-Content-Type-Options"), test.nosniff)
			}
		})
	}
}

func TestMethodsAndContentTypes(t *testing.T) {
	handler := NewHandler(fstest.MapFS{
		"index.html":       {Data: []byte("<html>home</html>")},
		"assets/worker.js": {Data: []byte("self.onmessage = () => {}")},
	})
	for _, method := range []string{http.MethodGet, http.MethodHead} {
		t.Run(method, func(t *testing.T) {
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, httptest.NewRequest(method, "/tools/assets/worker.js", nil))
			if response.Code != http.StatusOK || !strings.Contains(response.Header().Get("Content-Type"), "javascript") {
				t.Fatalf("worker response = %d, %q", response.Code, response.Header().Get("Content-Type"))
			}
			if method == http.MethodHead && response.Body.Len() != 0 {
				t.Fatal("HEAD response must not include a body")
			}
		})
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest(http.MethodPost, "/tools/", nil))
	if response.Code != http.StatusMethodNotAllowed {
		t.Fatalf("POST status = %d, want 405", response.Code)
	}
}

func TestPrecompressedAssetsAndCaching(t *testing.T) {
	const name = "assets/app-AbCd1234.js"
	const source = "console.log('Forge');"
	var compressed bytes.Buffer
	writer := gzip.NewWriter(&compressed)
	if _, err := writer.Write([]byte(source)); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	handler := NewHandler(fstest.MapFS{
		"index.html":       {Data: []byte(source)},
		name:               {Data: []byte(source)},
		".gzip/" + name:    {Data: compressed.Bytes()},
		".gzip/index.html": {Data: compressed.Bytes()},
		"assets/logo.png":  {Data: []byte("logo")},
	})
	for _, test := range []struct {
		name, accept, method, byteRange string
		status                          int
		encoding                        string
	}{
		{"gzip", "gzip, br", "GET", "", 200, "gzip"},
		{"gzip HEAD", "gzip", "HEAD", "", 200, "gzip"},
		{"identity", "", "GET", "", 200, ""},
		{"gzip refused", "*;q=1, gzip;q=0", "GET", "", 200, ""},
		{"identity preferred", "gzip;q=0.5, identity;q=1", "GET", "", 200, ""},
		{"wildcard", "*;q=1, identity;q=0", "GET", "", 200, "gzip"},
		{"identity range", "identity", "GET", "bytes=0-6", 206, ""},
		{"gzip range", "gzip", "GET", "bytes=0-6", 200, "gzip"},
		{"gzip multi-range", "gzip, identity;q=0", "GET", "bytes=0-6,10-15", 200, "gzip"},
		{"neither accepted", "gzip;q=0, identity;q=0", "GET", "", 406, ""},
	} {
		t.Run(test.name, func(t *testing.T) {
			request := httptest.NewRequest(test.method, "/tools/"+name, nil)
			request.Header.Set("Accept-Encoding", test.accept)
			request.Header.Set("Range", test.byteRange)
			response := httptest.NewRecorder()
			handler.ServeHTTP(response, request)
			if response.Code != test.status || response.Header().Get("Content-Encoding") != test.encoding {
				t.Fatalf("response = %d, encoding %q", response.Code, response.Header().Get("Content-Encoding"))
			}
			if test.status == 406 {
				return
			}
			if response.Header().Get("Vary") != "Accept-Encoding" || !strings.Contains(response.Header().Get("Cache-Control"), "immutable") || !strings.Contains(response.Header().Get("Content-Type"), "javascript") {
				t.Fatalf("incorrect response headers: %v", response.Header())
			}
			if test.encoding == "gzip" {
				if response.Header().Get("Content-Length") != strconv.Itoa(compressed.Len()) || response.Header().Get("Accept-Ranges") != "none" || response.Header().Get("Content-Range") != "" {
					t.Fatalf("wrong gzip representation headers: %v", response.Header())
				}
			}
			if test.status == http.StatusPartialContent && (response.Header().Get("Accept-Ranges") != "bytes" || response.Header().Get("Content-Range") != "bytes 0-6/21") {
				t.Fatalf("wrong partial response headers: %v", response.Header())
			}
			if test.method == "HEAD" {
				if response.Body.Len() != 0 {
					t.Fatal("HEAD includes a body")
				}
				return
			}
			body := response.Body.Bytes()
			if test.encoding == "gzip" {
				reader, err := gzip.NewReader(response.Body)
				if err != nil {
					t.Fatal(err)
				}
				body, err = io.ReadAll(reader)
				reader.Close()
				if err != nil {
					t.Fatal(err)
				}
			}
			want := source
			if test.status == http.StatusPartialContent {
				want = source[:7]
			}
			if string(body) != want {
				t.Fatalf("body = %q, want %q", body, want)
			}
		})
	}
	for _, name := range []string{"/tools/", "/tools/assets/logo.png"} {
		response := httptest.NewRecorder()
		request := httptest.NewRequest("GET", name, nil)
		request.Header.Set("Accept-Encoding", "gzip")
		handler.ServeHTTP(response, request)
		if response.Code != 200 || response.Header().Get("Cache-Control") != "no-cache" {
			t.Fatalf("unversioned resource %q: %d %v", name, response.Code, response.Header())
		}
	}
	for _, test := range []struct {
		path, ifMatch string
		status        int
	}{
		{"/tools/index.html", "", http.StatusMovedPermanently},
		{"/tools/" + name, `"unknown"`, http.StatusPreconditionFailed},
	} {
		request := httptest.NewRequest(http.MethodGet, test.path, nil)
		request.Header.Set("Accept-Encoding", "gzip")
		request.Header.Set("If-Match", test.ifMatch)
		response := httptest.NewRecorder()
		handler.ServeHTTP(response, request)
		if response.Code != test.status || response.Header().Get("Content-Encoding") != "" || response.Header().Get("Content-Length") != "" {
			t.Fatalf("non-file response %q: %d %v", test.path, response.Code, response.Header())
		}
	}
	response := httptest.NewRecorder()
	handler.ServeHTTP(response, httptest.NewRequest("GET", "/tools/.gzip/"+name, nil))
	if response.Code != 404 {
		t.Fatal("compressed storage must stay private")
	}
}
