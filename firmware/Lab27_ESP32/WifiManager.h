#pragma once
void connectWiFi();
void checkWiFi(unsigned long now);
bool isOnline();
int signalRssi();
unsigned long reconnectCount();
const char* signalLabel();
