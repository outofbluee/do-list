FROM nginx:alpine

COPY index.html style.css script.js api.js config.js dates.js api-url.txt /usr/share/nginx/html/do-list/
COPY assets/favicon.ico /usr/share/nginx/html/do-list/assets/favicon.ico
COPY --chmod=755 20-public-api-url.sh /docker-entrypoint.d/
COPY default.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
