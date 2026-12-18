#pragma once
// Host only. No https://, port, slash or spaces.
static const char AWS_HOST[] = "YOUR_ENDPOINT";
// Replace each entire placeholder line with a complete PEM file, including BEGIN and END.
static const char ROOT_PEM[] = R"PEM(
PASTE_AMAZON_ROOT_CA_1_HERE
)PEM";
static const char DEVICE_PEM[] = R"PEM(
PASTE_DEVICE_CERTIFICATE_HERE
)PEM";
static const char KEY_PEM[] = R"PEM(
PASTE_DEVICE_PRIVATE_KEY_HERE
)PEM";
