# A local copy of the Hostinger setup, for tests only.
FROM php:8.3-apache
RUN docker-php-ext-install pdo_mysql && a2enmod rewrite headers && sed -ri 's/AllowOverride None/AllowOverride All/' /etc/apache2/apache2.conf
ENV APACHE_DOCUMENT_ROOT=/srv/public_html
RUN mkdir -p /srv/public_html && sed -ri 's#/var/www/html#/srv/public_html#g' /etc/apache2/sites-available/*.conf && printf '<Directory /srv/public_html>\nAllowOverride All\nRequire all granted\n</Directory>\nServerName localhost\n' >> /etc/apache2/apache2.conf
