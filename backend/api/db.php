<?php
$pdo = new PDO(
  'mysql:host=127.0.0.1;dbname=gradproj;charset=utf8mb4',
  'root',
  '', // ضع كلمة المرور إن لديك
  [
    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
  ]
);
