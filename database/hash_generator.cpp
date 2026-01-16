#include <iostream>
#include <string>
#include <functional>
#include <sstream>

using namespace std;

string generateShortCode(const string& url) {
    hash<string> hasher;
    size_t hashValue = hasher(url);
    
    stringstream ss;
    ss << hex << (hashValue % 0xFFFFFF);
    string result = ss.str();
    
    while (result.length() < 6) {
        result = "0" + result;
    }
    
    return result.substr(0, 6);
}

int main(int argc, char* argv[]) {
    if (argc != 2) {
        cerr << "ссылка: " << argv[0] << " <url>" << endl;
        return 1;
    }
    
    string url = argv[1];
    string shortCode = generateShortCode(url);
    
    cout << shortCode << endl;
    
    return 0;
}
